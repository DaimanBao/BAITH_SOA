const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const helloRoutes = require('./routes/helloRoutes');

const app = express();

const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Kiểm tra trạng thái service
app.get('/', (req, res) => {
    res.status(200).json({
        message: 'Auth Service (BTH2) is running!',
        endpoints: ['POST /api/login', 'GET /api/auth', 'GET /api/hello']
    });
});

// Router
app.use('/api', authRoutes);
app.use('/api', helloRoutes);

// Alias theo mô tả BTH2: POST /login, GET /auth
app.use('/', authRoutes);

app.listen(PORT, () => {
    console.log(`Server đang chạy tại http://localhost:${PORT}`);
});
