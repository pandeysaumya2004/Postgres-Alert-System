import os
import csv
import psycopg2

# 1. Define the exact dummy data from dummy_sales_db.sql
DATA_SET = {
    "regions": {
        "headers": ["name", "country"],
        "rows": [
            ["North America", "USA"],
            ["Europe", "UK"],
            ["Asia", "Japan"]
        ]
    },
    "stores": {
        "headers": ["region_id", "name", "address"],
        "rows": [
            [1, "NY Downtown", "123 Broadway, NY"],
            [2, "London Central", "45 Oxford St, London"],
            [3, "Tokyo Shibuya", "789 Shibuya, Tokyo"]
        ]
    },
    "staff": {
        "headers": ["store_id", "first_name", "last_name", "role", "salary"],
        "rows": [
            [1, "John", "Doe", "Manager", 75000.00],
            [1, "Jane", "Smith", "Cashier", 40000.00],
            [2, "Alice", "Brown", "Manager", 70000.00],
            [3, "Kenji", "Sato", "Cashier", 45000.00]
        ]
    },
    "customers": {
        "headers": ["first_name", "last_name", "email", "phone", "loyalty_points"],
        "rows": [
            ["Michael", "Johnson", "michael@example.com", "555-1234", 150],
            ["Emily", "Davis", "emily@example.com", "555-5678", 300],
            ["Daniel", "Wilson", "daniel@example.com", "555-8765", 50],
            ["Sarah", "Miller", "sarah@example.com", "555-4321", 500]
        ]
    },
    "categories": {
        "headers": ["name", "description"],
        "rows": [
            ["Electronics", "Gadgets and devices"],
            ["Furniture", "Home and office furniture"],
            ["Clothing", "Apparel and accessories"]
        ]
    },
    "suppliers": {
        "headers": ["name", "contact_name", "contact_email"],
        "rows": [
            ["TechCorp", "Tom Hardy", "tom@techcorp.com"],
            ["WoodWorks", "Emma Stone", "emma@woodworks.com"],
            ["FashionLine", "Chris Evans", "chris@fashionline.com"]
        ]
    },
    "products": {
        "headers": ["category_id", "supplier_id", "name", "price", "cost"],
        "rows": [
            [1, 1, "Smartphone X", 999.99, 600.00],
            [1, 1, "Laptop Pro", 1499.99, 1000.00],
            [2, 2, "Office Chair", 199.99, 100.00],
            [2, 2, "Oak Desk", 399.99, 200.00],
            [3, 3, "Cotton T-Shirt", 29.99, 10.00],
            [3, 3, "Denim Jeans", 59.99, 25.00]
        ]
    },
    "inventory": {
        "headers": ["store_id", "product_id", "quantity"],
        "rows": [
            [1, 1, 50],
            [1, 2, 30],
            [1, 3, 100],
            [2, 1, 20],
            [2, 4, 15],
            [3, 5, 200],
            [3, 6, 150]
        ]
    },
    "shipping_methods": {
        "headers": ["name", "cost", "estimated_days"],
        "rows": [
            ["Standard", 5.00, 5],
            ["Express", 15.00, 2],
            ["Overnight", 30.00, 1]
        ]
    },
    "invoices": {
        "headers": ["customer_id", "store_id", "staff_id", "shipping_method_id", "total_amount", "status"],
        "rows": [
            [1, 1, 2, 2, 0.00, "Paid"],
            [2, 2, 3, 1, 0.00, "Pending"],
            [3, 1, 2, 3, 0.00, "Shipped"],
            [4, 3, 4, 1, 0.00, "Paid"]
        ]
    },
    "invoice_items": {
        "headers": ["invoice_id", "product_id", "quantity", "unit_price"],
        "rows": [
            [1, 1, 1, 999.99],
            [1, 3, 1, 199.99],
            [2, 4, 1, 399.99],
            [3, 1, 1, 999.99],
            [3, 6, 1, 59.99],
            [4, 5, 3, 29.99],
            [4, 6, 1, 59.99]
        ]
    },
    "payments": {
        "headers": ["invoice_id", "amount", "payment_method"],
        "rows": [
            [1, 1214.98, "Credit Card"],
            [3, 1089.98, "Bank Transfer"],
            [4, 154.97, "Cash"]
        ]
    }
}

# The dependency order in which the tables must be imported/loaded
TABLES_ORDER = [
    "regions",
    "stores",
    "staff",
    "customers",
    "categories",
    "suppliers",
    "products",
    "inventory",
    "shipping_methods",
    "invoices",
    "invoice_items",
    "payments"
]

def generate_csv_files(output_dir="csv_data"):
    """Generates a CSV file for each table inside output_dir."""
    if not os.path.exists(output_dir):
        os.makedirs(output_dir)
        print(f"Created directory: {output_dir}")

    for table_name in TABLES_ORDER:
        table_info = DATA_SET[table_name]
        filepath = os.path.join(output_dir, f"{table_name}.csv")
        
        with open(filepath, "w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(table_info["headers"])
            writer.writerows(table_info["rows"])
            
        print(f"Generated: {filepath}")

def import_csv_files(db_config, output_dir="csv_data"):
    """Connects to Postgres and imports all generated CSVs in the correct order."""
    print("\nConnecting to PostgreSQL database...")
    try:
        conn = psycopg2.connect(**db_config)
        cursor = conn.cursor()
        print("Connected successfully!")
    except Exception as e:
        print(f"Database connection failed: {e}")
        return

    # Clear existing data in reverse dependency order to prevent FK violations
    print("\nClearing existing data (if any)...")
    for table_name in reversed(TABLES_ORDER):
        try:
            cursor.execute(f"TRUNCATE TABLE {table_name} RESTART IDENTITY CASCADE;")
            print(f"Truncated table: {table_name}")
        except Exception as e:
            print(f"Warning: Could not truncate table {table_name}: {e}")
            conn.rollback()

    # Import data using COPY
    print("\nImporting CSV files...")
    for table_name in TABLES_ORDER:
        filepath = os.path.join(output_dir, f"{table_name}.csv")
        headers = DATA_SET[table_name]["headers"]
        headers_str = ", ".join(headers)
        
        if not os.path.exists(filepath):
            print(f"CSV file not found, skipping: {filepath}")
            continue
            
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                copy_sql = f"COPY {table_name} ({headers_str}) FROM STDIN WITH CSV HEADER;"
                cursor.copy_expert(copy_sql, f)
                print(f"Successfully loaded CSV into table: {table_name}")
        except Exception as e:
            print(f"Failed to import {table_name}: {e}")
            conn.rollback()
            cursor.close()
            conn.close()
            return

    # Update invoice totals (matching the calculation at the end of dummy_sales_db.sql)
    print("\nUpdating invoice totals calculation...")
    try:
        update_invoices_sql = """
            UPDATE invoices i
            SET total_amount = (
                SELECT COALESCE(SUM(quantity * unit_price), 0)
                FROM invoice_items ii
                WHERE ii.invoice_id = i.invoice_id
            ) + (
                SELECT cost FROM shipping_methods sm WHERE sm.shipping_method_id = i.shipping_method_id
            );
        """
        cursor.execute(update_invoices_sql)
        print("Updated invoice total amounts successfully!")
    except Exception as e:
        print(f"Failed to update invoices: {e}")
        conn.rollback()

    # Commit all changes and close connection
    conn.commit()
    cursor.close()
    conn.close()
    print("\nAll data successfully loaded into database!")

if __name__ == "__main__":
    import argparse
    
    parser = argparse.ArgumentParser(description="Generate and import CSVs matching dummy_sales_db.sql")
    parser.add_argument("--generate-only", action="store_true", help="Only generate CSVs, do not import to DB")
    parser.add_argument("--host", default="localhost", help="Postgres DB host")
    parser.add_argument("--port", default=5432, type=int, help="Postgres DB port")
    parser.add_argument("--database", default="sales_invoice_db", help="Postgres DB name")
    parser.add_argument("--user", default="postgres", help="Postgres username")
    parser.add_argument("--password", default="", help="Postgres password")
    
    args = parser.parse_args()
    
    # 1. Generate the CSV files
    generate_csv_files()
    
    # 2. Optionally import them to the database
    if not args.generate_only:
        db_config = {
            "host": args.host,
            "port": args.port,
            "database": args.database,
            "user": args.user,
            "password": args.password
        }
        
        # Check if database password has been provided or ask
        if not args.password:
            import getpass
            args.password = getpass.getpass("Enter PostgreSQL password: ")
            db_config["password"] = args.password
            
        import_csv_files(db_config)
