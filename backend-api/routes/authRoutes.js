const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
require('dotenv').config();

const pool = require('../config/db');
const authenticateToken = require('../middleware/authMiddleware');

const router = express.Router();

const SECRET_KEY = process.env.JWT_SECRET;

const md5 = (value) => crypto.createHash('md5').update(value).digest('hex');

// Client có thể gửi password dạng plain, base64 hoặc md5
const isPasswordMatch = (input, stored) => {
    if (input === stored) return true;

    // stored là md5 của password
    if (md5(input) === stored) return true;

    // client gửi md5 của password, stored là plain
    if (md5(stored) === input) return true;

    try {
        const decoded = Buffer.from(input, 'base64').toString('utf8');

        // Chỉ chấp nhận khi input thực sự là base64 hợp lệ
        if (Buffer.from(decoded, 'utf8').toString('base64') === input) {
            if (decoded === stored) return true;
            if (md5(decoded) === stored) return true;
            if (md5(stored) === decoded) return true;
        }
    } catch (error) {
        return false;
    }

    return false;
};

// API đăng nhập
router.post('/login', async (req, res) => {
    try {
        const { userName, password } = req.body;

        // Kiểm tra dữ liệu đầu vào
        if (!userName || !password) {
            return res.status(400).json({
                message: 'Vui lòng nhập username và password'
            });
        }

        // Tìm user trong PostgreSQL
        const result = await pool.query(
            'SELECT * FROM users WHERE username = $1',
            [userName]
        );

        // Không tìm thấy user
        if (result.rows.length === 0) {
            return res.status(401).json({
                message: 'Username hoặc password không đúng'
            });
        }

        const user = result.rows[0];

        // Kiểm tra password (plain | base64 | md5)
        if (!isPasswordMatch(password, user.password)) {
            return res.status(401).json({
                message: 'Username hoặc password không đúng'
            });
        }

        // Tạo JWT
        const token = jwt.sign(
            {
                idUser: user.id_user,
                userName: user.username
            },
            SECRET_KEY,
            {
                expiresIn: '1h'
            }
        );

        // Lưu token vào database
        await pool.query(
            'UPDATE users SET token = $1 WHERE id_user = $2',
            [token, user.id_user]
        );

        res.status(200).json({
            message: 'Đăng nhập thành công',
            token: token
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: 'Lỗi server'
        });
    }
});

// API xác thực token
router.get('/auth', authenticateToken, (req, res) => {
    res.status(200).json({
        message: 'Token hợp lệ',
        user: req.user
    });
});

module.exports = router;
