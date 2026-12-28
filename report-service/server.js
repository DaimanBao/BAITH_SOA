const express = require('express');
const cors = require('cors');
require('dotenv').config();

const pool = require('./config/db');

const authenticateToken = require('./middleware/authMiddleware');
const reportRoutes = require('./routes/reportRoutes');

const app = express();

const PORT = process.env.PORT || 3003;

app.use(cors());
app.use(express.json());

// Kiểm tra trạng thái service và database
app.get('/', async (req, res) => {
    try {
        await pool.query('SELECT 1');

        res.status(200).json({
            message: 'Report Service (BTH5) is running!',
            database: 'Connected'
        });
    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: 'Database connection failed'
        });
    }
});

// Bảo vệ toàn bộ router bằng Auth Service (BTH2)
app.use('/reports', authenticateToken, reportRoutes);

app.listen(PORT, () => {
    console.log(`Report Service đang chạy tại http://localhost:${PORT}`);
});
