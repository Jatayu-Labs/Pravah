import os
from pathlib import Path
import psycopg2
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
db_url = os.environ["DATABASE_URL"]
sql = (Path(__file__).resolve().parent / "schema.sql").read_text(encoding="utf-8")

with psycopg2.connect(db_url) as conn:
    with conn.cursor() as cur:
        cur.execute(sql)
    conn.commit()

print("Schema applied successfully.")
