-- Create 12 tables for the Sales Invoice System

-- 1. regions
CREATE TABLE regions (
    region_id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    country VARCHAR(100) NOT NULL
);

-- 2. stores
CREATE TABLE stores (
    store_id SERIAL PRIMARY KEY,
    region_id INTEGER REFERENCES regions(region_id),
    name VARCHAR(150) NOT NULL,
    address TEXT
);

-- 3. staff
CREATE TABLE staff (
    staff_id SERIAL PRIMARY KEY,
    store_id INTEGER REFERENCES stores(store_id),
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    role VARCHAR(50),
    salary NUMERIC(10, 2)
);

-- 4. customers
CREATE TABLE customers (
    customer_id SERIAL PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE,
    phone VARCHAR(20),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    loyalty_points INTEGER DEFAULT 0
);

-- 5. categories
CREATE TABLE categories (
    category_id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT
);

-- 6. suppliers
CREATE TABLE suppliers (
    supplier_id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    contact_name VARCHAR(100),
    contact_email VARCHAR(150)
);

-- 7. products
CREATE TABLE products (
    product_id SERIAL PRIMARY KEY,
    category_id INTEGER REFERENCES categories(category_id),
    supplier_id INTEGER REFERENCES suppliers(supplier_id),
    name VARCHAR(200) NOT NULL,
    price NUMERIC(10, 2) NOT NULL,
    cost NUMERIC(10, 2) NOT NULL
);

-- 8. inventory
CREATE TABLE inventory (
    inventory_id SERIAL PRIMARY KEY,
    store_id INTEGER REFERENCES stores(store_id),
    product_id INTEGER REFERENCES products(product_id),
    quantity INTEGER NOT NULL DEFAULT 0,
    last_restocked TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(store_id, product_id)
);

-- 9. shipping_methods
CREATE TABLE shipping_methods (
    shipping_method_id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    cost NUMERIC(10, 2) NOT NULL,
    estimated_days INTEGER
);

-- 10. invoices
CREATE TABLE invoices (
    invoice_id SERIAL PRIMARY KEY,
    customer_id INTEGER REFERENCES customers(customer_id),
    store_id INTEGER REFERENCES stores(store_id),
    staff_id INTEGER REFERENCES staff(staff_id),
    shipping_method_id INTEGER REFERENCES shipping_methods(shipping_method_id),
    total_amount NUMERIC(12, 2) DEFAULT 0.00,
    status VARCHAR(50) DEFAULT 'Pending', -- Pending, Paid, Cancelled, Shipped
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 11. invoice_items
CREATE TABLE invoice_items (
    invoice_item_id SERIAL PRIMARY KEY,
    invoice_id INTEGER REFERENCES invoices(invoice_id) ON DELETE CASCADE,
    product_id INTEGER REFERENCES products(product_id),
    quantity INTEGER NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL,
    line_total NUMERIC(12, 2) GENERATED ALWAYS AS (quantity * unit_price) STORED
);

-- 12. payments
CREATE TABLE payments (
    payment_id SERIAL PRIMARY KEY,
    invoice_id INTEGER REFERENCES invoices(invoice_id),
    amount NUMERIC(12, 2) NOT NULL,
    payment_method VARCHAR(50), -- Credit Card, Cash, Bank Transfer
    payment_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert Dummy Data
INSERT INTO regions (name, country) VALUES
('North America', 'USA'),
('Europe', 'UK'),
('Asia', 'Japan');

INSERT INTO stores (region_id, name, address) VALUES
(1, 'NY Downtown', '123 Broadway, NY'),
(2, 'London Central', '45 Oxford St, London'),
(3, 'Tokyo Shibuya', '789 Shibuya, Tokyo');

INSERT INTO staff (store_id, first_name, last_name, role, salary) VALUES
(1, 'John', 'Doe', 'Manager', 75000),
(1, 'Jane', 'Smith', 'Cashier', 40000),
(2, 'Alice', 'Brown', 'Manager', 70000),
(3, 'Kenji', 'Sato', 'Cashier', 45000);

INSERT INTO customers (first_name, last_name, email, phone, loyalty_points) VALUES
('Michael', 'Johnson', 'michael@example.com', '555-1234', 150),
('Emily', 'Davis', 'emily@example.com', '555-5678', 300),
('Daniel', 'Wilson', 'daniel@example.com', '555-8765', 50),
('Sarah', 'Miller', 'sarah@example.com', '555-4321', 500);

INSERT INTO categories (name, description) VALUES
('Electronics', 'Gadgets and devices'),
('Furniture', 'Home and office furniture'),
('Clothing', 'Apparel and accessories');

INSERT INTO suppliers (name, contact_name, contact_email) VALUES
('TechCorp', 'Tom Hardy', 'tom@techcorp.com'),
('WoodWorks', 'Emma Stone', 'emma@woodworks.com'),
('FashionLine', 'Chris Evans', 'chris@fashionline.com');

INSERT INTO products (category_id, supplier_id, name, price, cost) VALUES
(1, 1, 'Smartphone X', 999.99, 600.00),
(1, 1, 'Laptop Pro', 1499.99, 1000.00),
(2, 2, 'Office Chair', 199.99, 100.00),
(2, 2, 'Oak Desk', 399.99, 200.00),
(3, 3, 'Cotton T-Shirt', 29.99, 10.00),
(3, 3, 'Denim Jeans', 59.99, 25.00);

INSERT INTO inventory (store_id, product_id, quantity) VALUES
(1, 1, 50),
(1, 2, 30),
(1, 3, 100),
(2, 1, 20),
(2, 4, 15),
(3, 5, 200),
(3, 6, 150);

INSERT INTO shipping_methods (name, cost, estimated_days) VALUES
('Standard', 5.00, 5),
('Express', 15.00, 2),
('Overnight', 30.00, 1);

INSERT INTO invoices (customer_id, store_id, staff_id, shipping_method_id, total_amount, status) VALUES
(1, 1, 2, 2, 0.00, 'Paid'),
(2, 2, 3, 1, 0.00, 'Pending'),
(3, 1, 2, 3, 0.00, 'Shipped'),
(4, 3, 4, 1, 0.00, 'Paid');

INSERT INTO invoice_items (invoice_id, product_id, quantity, unit_price) VALUES
(1, 1, 1, 999.99),
(1, 3, 1, 199.99),
(2, 4, 1, 399.99),
(3, 1, 1, 999.99),
(3, 6, 1, 59.99),
(4, 5, 3, 29.99),
(4, 6, 1, 59.99);

-- Update invoices total_amount to match invoice_items line totals
UPDATE invoices i
SET total_amount = (
    SELECT COALESCE(SUM(line_total), 0)
    FROM invoice_items ii
    WHERE ii.invoice_id = i.invoice_id
) + (
    SELECT cost FROM shipping_methods sm WHERE sm.shipping_method_id = i.shipping_method_id
);

INSERT INTO payments (invoice_id, amount, payment_method) VALUES
(1, 1214.98, 'Credit Card'),
(3, 1089.98, 'Bank Transfer'),
(4, 154.97, 'Cash');
