const express = require('express');
const mysql = require('mysql2');
const bodyParser = require('body-parser');
const cors = require('cors');

const app = express();
app.use(bodyParser.json());
app.use(cors());

// DB connection
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: 'root',
    database: 'fake_review_system'
});

db.connect(err => {
    if (err) console.log(err);
    else console.log("Connected to MySQL");
});


// ================= 🔐 LOGIN API =================
app.post('/login', (req, res) => {
    const { email, password } = req.body;

    db.query(
        "SELECT * FROM users WHERE email=? AND password=?",
        [email, password],
        (err, result) => {

            if (err) return res.send(err);

            if (result.length === 0) {
                return res.json({ error: "Invalid login" });
            }

            res.json({ role: result[0].role, user_id: result[0].id });
        }
    );
});


// ================= 🆕 REGISTER API =================
app.post('/register', (req, res) => {
    const { email, password } = req.body;

    db.query(
        "INSERT INTO users (email, password, role) VALUES (?, ?, 'USER')",
        [email, password],
        (err) => {
            if (err) return res.send("User already exists");
            res.send("User registered successfully");
        }
    );
});


// ================= 👤 USER REVIEW API =================
app.post('/review', (req, res) => {
    const { user_id, product_id, review_text, rating } = req.body;

    db.query("SELECT * FROM users WHERE id = ?", [user_id], (err, users) => {
        if (err) return res.send(err);

        const user = users[0];

        if (!user) return res.send("User not found");

        if (user.is_blacklisted) {
            return res.send("User is blacklisted");
        }

        let isSuspicious = false;

        // 🔥 NEW LOGIC: same user + same text + same rating
        db.query(
            "SELECT * FROM reviews WHERE user_id=? AND review_text=? AND rating=?",
            [user_id, review_text, rating],
            (err, reviews) => {

                if (err) return res.send(err);

                if (reviews.length > 0) {
                    isSuspicious = true;
                }

                const sql = `INSERT INTO reviews 
                (user_id, product_id, review_text, rating, status, is_suspicious) 
                VALUES (?, ?, ?, ?, 'PENDING', ?)`;

                db.query(sql, [user_id, product_id, review_text, rating, isSuspicious], (err) => {
                    if (err) return res.send(err);

                    if (isSuspicious) {

                        db.query(
                            "UPDATE users SET suspicious_count = suspicious_count + 1 WHERE id = ?",
                            [user_id]
                        );

                        if (user.suspicious_count + 1 >= 3) {
                            db.query(
                                "UPDATE users SET is_blacklisted = true WHERE id = ?",
                                [user_id]
                            );
                        }
                    }

                    res.send(
                        isSuspicious
                            ? "⚠️ Suspicious review detected"
                            : "✅ Review submitted (authentic)"
                    );
                });
            }
        );
    });
});


// ================= 🧑‍💼 ADMIN APIs =================

// 🔹 Get Pending Reviews (UPDATED WITH JOIN)
app.get('/reviews/pending', (req, res) => {

    const sql = `
    SELECT r.*, p.name AS product_name, u.email AS user_email
    FROM reviews r
    JOIN products p ON r.product_id = p.id
    JOIN users u ON r.user_id = u.id
    WHERE r.status = 'PENDING'
    ORDER BY p.name
    `;

    db.query(sql, (err, result) => {
        if (err) return res.send(err);
        res.json(result);
    });
});


// 🔹 Approve Review
app.put('/review/approve/:id', (req, res) => {
    const id = req.params.id;

    db.query("UPDATE reviews SET status='APPROVED' WHERE id = ?", [id], (err) => {
        if (err) return res.send(err);
        res.send("Review Approved");
    });
});


// 🔹 Reject Review
app.put('/review/reject/:id', (req, res) => {
    const id = req.params.id;

    db.query("UPDATE reviews SET status='REJECTED', is_fake=true WHERE id = ?", [id], (err) => {
        if (err) return res.send(err);
        res.send("Review Rejected");
    });
});


// 🔹 Get Blacklisted Users
app.get('/users/blacklisted', (req, res) => {
    db.query("SELECT * FROM users WHERE is_blacklisted = true", (err, result) => {
        if (err) return res.send(err);
        res.json(result);
    });
});


// 🔹 Dashboard Stats
app.get('/stats', (req, res) => {

    db.query("SELECT COUNT(*) AS total FROM reviews", (err, totalRes) => {

        db.query("SELECT COUNT(*) AS fake FROM reviews WHERE is_fake=1", (err, fakeRes) => {

            db.query("SELECT COUNT(*) AS blacklisted FROM users WHERE is_blacklisted=1", (err, blackRes) => {

                res.json({
                    total: totalRes[0].total,
                    fake: fakeRes[0].fake,
                    blacklisted: blackRes[0].blacklisted
                });

            });
        });
    });
});


// ================= 🚀 START SERVER =================
app.listen(3000, () => {
    console.log("Server running on port 3000");
});