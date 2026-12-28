CREATE TABLE IF NOT EXISTS users (
    id_user SERIAL PRIMARY KEY,
    username VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    token VARCHAR(255)
);

-- Tài khoản mặc định dùng để thử nghiệm (password: 123456)
INSERT INTO users (username, password)
VALUES ('admin', '123456')
ON CONFLICT (username) DO NOTHING;
