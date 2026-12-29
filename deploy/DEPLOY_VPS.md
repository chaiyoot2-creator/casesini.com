# CASESINI — Production VPS Deployment Runbook (`https://casesini.com`)

คู่มือการ Deploy **CASESINI** (`https://casesini.com`, พร้อม Canonical Redirect จาก `www.casesini.com` และ `casesini.skillhall.art`) ลงบน Ubuntu VPS **`vps.theeratfeed.com` (`168.222.27.68`)** ซึ่งรัน **OrbitDeck** และ **nginx/1.24.0**

> **Security Rule:** ห้ามบันทึก, commit หรือวางรหัสผ่าน VPS / API Keys ลงใน git, log หรือแชท ให้เก็บไว้เฉพาะในไฟล์ `/opt/casesini/.env` บนเซิร์ฟเวอร์เท่านั้น

---

## 1. ตรวจสอบ DNS ก่อนออก SSL

Namecheap Advanced DNS สำหรับ `casesini.com`:
- `A Record` | Host `@` → `168.222.27.68`
- `CNAME Record` | Host `www` → `casesini.com.`

เช็กบนเซิร์ฟเวอร์ว่า DNS ชี้มาครบทั้ง 3 ชื่อแล้ว:
```bash
dig +short casesini.com
dig +short www.casesini.com
dig +short casesini.skillhall.art
```
ทุกบรรทัดต้องได้ **`168.222.27.68`** (สำหรับ `www.casesini.com` จะแสดง `casesini.com.` แล้วตามด้วย `168.222.27.68`)

---

## 2. เตรียมเซิร์ฟเวอร์และอัปโหลดโค้ด

```bash
# 1) SSH เข้าเซิร์ฟเวอร์ (หรือเปิด Terminal ใน OrbitDeck)
ssh <YOUR_USER>@vps.theeratfeed.com

# 2) ตรวจสอบ Docker, Docker Compose v2 และ Nginx
docker --version
docker compose version
nginx -v   # nginx/1.24.0

# 3) เตรียมโฟลเดอร์แอปและ ACME webroot
sudo mkdir -p /opt/casesini /var/www/certbot
sudo chown -R "$USER":"$USER" /opt/casesini
cd /opt/casesini
```

อัปโหลดไฟล์โปรเจกต์ไปที่ `/opt/casesini` (ผ่าน `git clone` หรือ `rsync`/`scp` จากเครื่อง Windows — ไม่ต้องคัดลอก `node_modules`, `.next`, `.pglite-data`, `.env.local`):
```powershell
# ตัวอย่างจาก Windows PowerShell (ใช้ scp หรือ git push แล้ว git pull บน VPS)
# แนะนำใช้ Git repo ส่วนตัวจะอัปเดตเวอร์ชันใหม่ได้ง่ายที่สุด
```

---

## 3. สร้างไฟล์ `.env` และ Secret ที่แข็งแรง

```bash
cd /opt/casesini
cp .env.example .env

# สร้าง secret แบบ Hex (ปลอดภัยกับ DATABASE_URL)
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
echo "ADMIN_SESSION_SECRET=$(openssl rand -hex 32)"
echo "CASESINI_MCP_ADMIN_TOKEN=$(openssl rand -hex 32)"
echo "INDEXNOW_API_KEY=$(openssl rand -hex 16)"

nano .env
```

ค่าสำคัญใน `/opt/casesini/.env`:
- `NEXT_PUBLIC_SITE_URL=https://casesini.com`
- `NODE_ENV=production`
- `POSTGRES_DB=casesini` / `POSTGRES_USER=casesini` / `POSTGRES_PASSWORD=<hex 24 bytes>`
- `DATABASE_URL=postgresql://casesini:<POSTGRES_PASSWORD>@casesini-db:5432/casesini`
- `ADMIN_EMAIL=admin@casesini.com`
- `ADMIN_PASSWORD=<รหัสผ่านแอดมินที่แข็งแรง >= 8 ตัวอักษร>`
- `ADMIN_SESSION_SECRET=<hex 32 bytes>`
- `CASESINI_MCP_ADMIN_TOKEN=<hex 32 bytes>`
- `UPLOAD_DIR=/app/uploads/products`
- `SEED_DEMO_DATA=false` *(หรือ `true` ชั่วคราวในครั้งแรกถ้าอยากเห็นสินค้าตัวอย่าง 6 ชิ้นก่อน แล้วค่อยเปลี่ยนเป็น `false`)*
- `PAYMENT_MOCK_MODE=false` / `NEXT_PUBLIC_PAYMENT_MOCK_MODE=false` / `ALLOW_PAYMENT_MOCK=false`
- PaySolutions & PayPal keys (`PAYPAL_ENV=live`, `PAYPAL_MODE=live` เมื่อเปิดรับเงินจริง)
- Email & LINE OA (`RESEND_API_KEY`, `EMAIL_FROM="CASESINI <orders@casesini.com>"`, `LINE_CHANNEL_ACCESS_TOKEN`, `LINE_CHANNEL_SECRET`, `NEXT_PUBLIC_LINE_OA_ID=@casesini`)
- SEO & Indexing (`INDEXNOW_API_KEY`, `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`)

```bash
chmod 600 /opt/casesini/.env
```

---

## 4. รัน Docker Compose (Postgres 16 + Next.js 16)

```bash
cd /opt/casesini
docker compose up -d --build

# ตรวจสอบสถานะ (ทั้ง casesini-db และ casesini-web ต้อง healthy)
docker compose ps

# ทดสอบ Health ผ่าน loopback
curl -i http://127.0.0.1:3150/api/health
```

> หมายเหตุ: หากเปลี่ยนค่า `NEXT_PUBLIC_*` ใน `.env` ภายหลัง ให้รัน `docker compose up -d --build casesini-web` เพื่อให้ Next.js ฝังค่าใหม่ตอน build

---

## 5. ออก Let's Encrypt SSL ฟรี + ตั้งค่า Nginx (`casesini.com`)

> **OrbitDeck Note:** ตรวจสอบใน `/etc/nginx/sites-enabled/` ว่าไม่มี vhost เก่าของ `casesini.com` หรือ `casesini.skillhall.art` ชนอยู่ก่อน

### ขั้นที่ 5.1 เปิดพอร์ต 80 ชั่วคราวเพื่อรับ ACME Challenge
```bash
sudo mkdir -p /var/www/certbot

sudo tee /etc/nginx/sites-available/casesini.com.conf > /dev/null <<'EOF'
server {
    listen 80;
    listen [::]:80;
    server_name casesini.com www.casesini.com casesini.skillhall.art;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
        allow all;
    }

    location / {
        return 200 'casesini bootstrap ok';
        add_header Content-Type text/plain;
    }
}
EOF

sudo rm -f /etc/nginx/sites-enabled/casesini.skillhall.art.conf
sudo ln -sf /etc/nginx/sites-available/casesini.com.conf /etc/nginx/sites-enabled/casesini.com.conf
sudo nginx -t && sudo systemctl reload nginx
```

### ขั้นที่ 5.2 ออกใบรับรอง SSL ครอบคลุมทั้ง 3 โดเมนในใบเดียว
```bash
sudo certbot certonly --webroot -w /var/www/certbot \
  --cert-name casesini.com \
  -d casesini.com -d www.casesini.com -d casesini.skillhall.art \
  --email admin@casesini.com \
  --agree-tos --no-eff-email
```

### ขั้นที่ 5.3 เปิดใช้ Nginx Reverse Proxy ตัวเต็ม (HTTPS + Redirect + MCP + Webhooks)
```bash
sudo cp /opt/casesini/deploy/nginx/casesini.com.conf /etc/nginx/sites-available/casesini.com.conf
sudo nginx -t && sudo systemctl reload nginx

# ทดสอบต่ออายุ Cert อัตโนมัติ
sudo certbot renew --dry-run
```

### ขั้นที่ 5.4 ตรวจสอบทุก Endpoint ผ่าน HTTPS
```bash
curl -I https://casesini.com/th
curl -I https://www.casesini.com/th            # ต้องได้ 301 -> https://casesini.com/th
curl -I https://casesini.skillhall.art/th      # ต้องได้ 301 -> https://casesini.com/th
curl -i https://casesini.com/api/health
curl -i https://casesini.com/robots.txt
curl -i https://casesini.com/sitemap.xml
curl -i https://casesini.com/llms.txt
curl -i https://casesini.com/feed/products.xml
curl -i https://casesini.com/indexnow-key.txt
```

---

## 6. ตั้งค่า Webhooks & Antigravity MCP

- **PaySolutions Post Back URL:** `https://casesini.com/api/webhooks/paysolutions`
- **PayPal Webhook URL:** `https://casesini.com/api/webhooks/paypal` (`PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.REFUNDED`)
- **LINE OA Webhook URL:** `https://casesini.com/api/webhooks/line`
- **Antigravity MCP (`mcp_config.json`):**
  ```json
  {
    "mcpServers": {
      "casesini": {
        "serverUrl": "https://casesini.com/api/mcp",
        "headers": {
          "Authorization": "Bearer <CASESINI_MCP_ADMIN_TOKEN>"
        }
      }
    }
  }
  ```

---

## 7. เปิดระบบ SEO & AI Indexing ทันทีหลังออนไลน์

1. **Google Search Console:** ยืนยันโดเมน `casesini.com` แล้วส่ง `https://casesini.com/sitemap.xml`
2. **Bing Webmaster Tools (สำคัญมากสำหรับ ChatGPT Search):** นำเข้าจาก GSC หรือยืนยันโดเมนแล้วส่ง `https://casesini.com/sitemap.xml`
3. **Google Merchant Center (Free Listings):** เพิ่มฟีดสินค้า `https://casesini.com/feed/products.xml`
4. **Admin → แท็บ `ออเดอร์ & MCP`:** กดปุ่ม **`Ping IndexNow ทันที`** เพื่อแจ้ง Bing/IndexNow ทันที

---

## 8. ตั้งค่า Content Studio Auto-Publisher Cron (ทุก 1 นาที)

สำหรับตั้งเวลาเผยแพร่บทความและโพสต์ Facebook Page อัตโนมัติ ให้สร้างสคริปต์ยิงผ่าน loopback `127.0.0.1:3150` พร้อม `CRON_SECRET` (เก็บค่าใน `/opt/casesini/.env` เท่านั้น ห้าม commit):

```bash
sudo tee /usr/local/bin/casesini-publish-cron.sh > /dev/null <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
CRON_SECRET="$(grep '^CRON_SECRET=' /opt/casesini/.env | cut -d= -f2-)"
curl -fsS -X POST "http://127.0.0.1:3150/api/cron/publish-scheduled" \
  -H "Authorization: Bearer ${CRON_SECRET}" > /dev/null
EOF
sudo chmod 700 /usr/local/bin/casesini-publish-cron.sh

sudo tee /etc/cron.d/casesini-content-scheduler > /dev/null <<'EOF'
* * * * * root /usr/local/bin/casesini-publish-cron.sh >> /var/log/casesini-cron.log 2>&1
EOF
```

ค่า Environment ที่เกี่ยวข้องใน `/opt/casesini/.env`:
- `CRON_SECRET` (`openssl rand -hex 24`)
- `CONTENT_ENCRYPTION_KEY` (`openssl rand -hex 24` สำหรับเข้ารหัส token ใน DB ด้วย AES-256-GCM)
- `GEMINI_API_KEY` (optional — สำหรับสร้างฉบับร่างบทความข่าว SEO อัตโนมัติ)
