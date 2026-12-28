# Bài thực hành SOA - Hệ thống bán hàng (RESTful API + JWT)

Dự án gồm 4 service độc lập (mỗi service 1 cổng, 1 database riêng) và 1 client:

| Service / App       | Cổng | Database       | Nhiệm vụ                                              | Bài  |
| ------------------- | ---- | -------------- | ----------------------------------------------------- | ---- |
| `backend-api`       | 3000 | `auth_db`      | Đăng nhập, sinh JWT, xác thực token, Hello World      | BTH1, BTH2 |
| `product-service`   | 3001 | `product_db`   | CRUD sản phẩm                                         | BTH3 |
| `order-service`     | 3002 | `order_db`     | CRUD đơn hàng + order_items, kiểm tra tồn kho         | BTH4 |
| `report-service`    | 3003 | `report_db`    | Báo cáo đơn hàng / sản phẩm (doanh thu, chi phí, lợi nhuận) | BTH5 |
| `frontend-app`      | 3004 | -              | Giao diện client + quy trình mua hàng                 | BTH6 |

Mỗi service tự xác thực bằng cách gọi `GET http://localhost:3000/api/auth` (Auth Service của BTH2).

## 1. Chuẩn bị cơ sở dữ liệu (PostgreSQL)

Tạo 4 database riêng và chạy schema tương ứng:

```bash
psql -U postgres -c "CREATE DATABASE auth_db;"
psql -U postgres -c "CREATE DATABASE product_db;"
psql -U postgres -c "CREATE DATABASE order_db;"
psql -U postgres -c "CREATE DATABASE report_db;"

psql -U postgres -d auth_db    -f backend-api/sql/schema.sql
psql -U postgres -d product_db -f product-service/sql/schema.sql
psql -U postgres -d order_db   -f order-service/sql/schema.sql
psql -U postgres -d report_db  -f report-service/sql/schema.sql
```

Tài khoản mặc định sau khi chạy schema auth: `admin` / `123456`.

### Tuỳ chọn: chạy PostgreSQL bằng Docker

Nếu không cài PostgreSQL trực tiếp, có thể dùng Docker với cổng host `5454`:

```bash
docker run -d --name soa-lab-postgres \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -p 5454:5432 postgres:17

docker exec soa-lab-postgres psql -U postgres -c "CREATE DATABASE auth_db;"
docker exec soa-lab-postgres psql -U postgres -c "CREATE DATABASE product_db;"
docker exec soa-lab-postgres psql -U postgres -c "CREATE DATABASE order_db;"
docker exec soa-lab-postgres psql -U postgres -c "CREATE DATABASE report_db;"

# Copy & chạy schema
docker cp backend-api/sql/schema.sql soa-lab-postgres:/tmp/auth_schema.sql
docker cp product-service/sql/schema.sql soa-lab-postgres:/tmp/product_schema.sql
docker cp order-service/sql/schema.sql soa-lab-postgres:/tmp/order_schema.sql
docker cp report-service/sql/schema.sql soa-lab-postgres:/tmp/report_schema.sql

docker exec soa-lab-postgres psql -U postgres -d auth_db    -f /tmp/auth_schema.sql
docker exec soa-lab-postgres psql -U postgres -d product_db -f /tmp/product_schema.sql
docker exec soa-lab-postgres psql -U postgres -d order_db   -f /tmp/order_schema.sql
docker exec soa-lab-postgres psql -U postgres -d report_db  -f /tmp/report_schema.sql
```

Khi dùng Docker cổng `5454`, đặt `DB_PORT=5454` trong các file `.env` (các `.env` hiện tại đã cấu hình sẵn như vậy).

## 2. Cấu hình môi trường

Mỗi service có file `.env.example`. Copy thành `.env` và sửa thông tin DB cho phù hợp:

```bash
# backend-api
PORT=3000
DB_HOST=localhost
DB_PORT=5432
DB_NAME=auth_db
DB_USER=postgres
DB_PASSWORD=postgres
JWT_SECRET=your_jwt_secret_key
```

Các service khác dùng cấu hình tương tự, kèm URL của các service liên quan (`AUTH_SERVICE_URL`, `PRODUCT_SERVICE_URL`, `ORDER_SERVICE_URL`).

## 3. Cài đặt và chạy

### Chạy nhanh toàn bộ hệ thống (Windows)

Nhấp đúp `scripts\start-all.bat` (hoặc chạy `.\scripts\start-all.ps1`). Script sẽ tự động:
- Tạo `.env` từ `.env.example` nếu chưa có
- Cài `node_modules` nếu còn thiếu
- Khởi động container PostgreSQL `soa-lab-postgres` (cổng 5454), tạo database + chạy schema nếu cần
- Chạy 5 service dưới nền, ghi log vào thư mục `logs/`
- Tùy chọn: `.\scripts\start-all.ps1 -Reinstall` để cài lại deps, `-SkipDocker` nếu dùng PostgreSQL riêng

Dừng hệ thống: `scripts\stop-all.bat` (hoặc `.\scripts\stop-all.ps1`; thêm `-StopDb` nếu muốn tắt cả container Postgres).

### Chạy thủ công

Chạy ở 5 terminal khác nhau:

```bash
# Auth Service (BTH1 + BTH2)
cd backend-api && npm install && npm start

# Product Service (BTH3)
cd product-service && npm install && npm start

# Order Service (BTH4)
cd order-service && npm install && npm start

# Report Service (BTH5)
cd report-service && npm install && npm start

# Client (BTH6)
cd frontend-app && npm install && npm start
```

Mở trình duyệt tại `http://localhost:3004`.

## 4. Danh sách API

### Auth Service (`http://localhost:3000`) - BTH1, BTH2
- `GET /` - kiểm tra service
- `POST /api/login` (alias `POST /login`) - body `{ "userName": "...", "password": "..." }` (password chấp nhận plain, base64, md5) → trả về JWT
- `GET /api/auth` (alias `GET /auth`) - header `Authorization: Bearer <token>` → kiểm tra token
- `GET /api/hello` - header `Authorization: Bearer <token>` → Hello World (được bảo vệ bởi middleware)

### Product Service (`http://localhost:3001`) - BTH3
- `GET /products`
- `GET /products/:id`
- `POST /products` - body `{ name, description, price, quantity }`
- `PUT /products/:id` - cập nhật (hỗ trợ cập nhật từng phần)
- `DELETE /products/:id`

### Order Service (`http://localhost:3002`) - BTH4
- `GET /orders`, `GET /orders/:id`, `POST /orders`, `PUT /orders/:id`, `DELETE /orders/:id`
- `GET /order_items`, `GET /order_items/:id`, `POST /order_items`, `PUT /order_items/:id`, `DELETE /order_items/:id`
- Tạo đơn / thêm mặt hàng sẽ kiểm tra tồn kho qua Product Service.

### Report Service (`http://localhost:3003`) - BTH5
- `GET /reports/orders`, `GET /reports/orders/:id`, `POST /reports/orders`, `DELETE /reports/orders/:id`
- `GET /reports/products`, `GET /reports/products/:id`, `POST /reports/products`, `DELETE /reports/products/:id`
- `POST /reports/orders` lấy dữ liệu đơn hàng từ Order Service; `POST /reports/products` xác thực sản phẩm qua Product Service.

### Quy trình mua hàng - BTH6
Có thể thực hiện trên tab **"Quy trình mua hàng (BTH6)"** của client, hoặc gọi API theo thứ tự:
1. `GET /products` (chọn sản phẩm)
2. `POST /orders` (tạo đơn)
3. `POST /order_items` (thêm sản phẩm)
4. `PUT /products/:id` (cập nhật tồn kho)
5. `PUT /orders/:id` (cập nhật trạng thái, ví dụ `completed`)
6. `POST /reports/orders` (tạo báo cáo đơn hàng)
7. `POST /reports/products` (tạo báo cáo sản phẩm)
8. `GET /reports/orders`, `GET /reports/products` (thống kê)

Tất cả các API (trừ `/`, `/api/login`) đều yêu cầu header `Authorization: Bearer <token>`.
