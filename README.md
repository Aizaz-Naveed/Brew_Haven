# ☕ Brew Haven: Artisanal Coffee E-Commerce Platform

**Problem:** Modern boutique cafes need a visually stunning, seamless digital storefront to handle orders without relying on heavy, expensive backend frameworks or third-party delivery apps that take high commissions.

**Solution:** A fully responsive, lightweight full-stack application built entirely with Vanilla HTML/CSS/JS, powered by Supabase for serverless PostgreSQL database management, secure admin authentication, and instant order processing.

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&logo=javascript&logoColor=black)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=flat&logo=supabase&logoColor=white)

---

## ✨ Key Features

- **Dynamic Storefront & Category Filtering:** A beautifully designed, boutique-style menu that loads coffee items and dynamic category filter pills directly from Supabase, automatically reflecting real-time **Available / Sold Out** stock states.
- **Smart Checkout System:** A seamless modal checkout with live price calculation, supporting both In-Store Pickup and Express Delivery.
- **Customer Contact Form:** Integrated storefront Contact Us section that delivers customer inquiries directly to Supabase `contact_messages` and the Admin Dashboard inbox.
- **Secure Admin Portal:** A protected login page using Supabase Auth.
- **Live Admin Dashboard (Roastery Command Center):**
  - **Order Management:** Search orders, filter by status or fulfillment mode, update order statuses (Pending → Preparing → Ready → Completed → Cancelled), print barista kitchen tickets, export orders to CSV, and delete cancelled/test orders.
  - **Menu Product Management:** Add new products with live storefront card preview, edit product pricing/details/images, toggle one-click **Available / Sold Out** stock status, and delete menu items.
  - **Category Management:** Create and delete menu categories with auto-generated slugs and display order.
  - **Sales Analytics:** View top-selling beverages by revenue, In-Store Pick Up vs. Express Delivery channel split, Average Order Value (AOV), and status breakdowns.
  - **Messages Inbox:** Read, mark as read/unread, and delete customer inquiries from `contact_messages`.
- **Row Level Security (RLS):** Database-level security ensuring customers can only insert orders, while only authenticated admins can read, update, and modify them.

---

## 🏗️ Architecture

This application uses a serverless architecture. The static frontend communicates directly with Supabase via the Supabase JS SDK, eliminating the need for a traditional backend server.

*(The frontend handles UI/UX and routes, while Supabase manages the database, RLS, and authentication).*

---

## 📁 Project Structure

```text
brew_haven/
├── admin-dashboard.html # Protected Admin Dashboard for order management
├── admin.html           # Admin Login portal
├── index.html           # Main customer storefront and dynamic menu
├── css/
│   └── style.css        # Global styles, CSS variables, and responsive design
├── js/
│   ├── supabase-config.js # Supabase connection (ignored in Git for security)
│   ├── main.js          # Storefront logic, dynamic rendering, and checkout
│   └── admin.js         # Auth session, KPI stats, and order CRUD operations
└── README.md
```

---

## 🛠️ Tech Stack

| Category | Technologies |
| :--- | :--- |
| **Frontend** | HTML5, CSS3, Vanilla JavaScript (ES6) |
| **Database** | Supabase (PostgreSQL) |
| **Authentication** | Supabase Auth (Email/Password) |
| **Security** | Row Level Security (RLS) Policies |
| **Hosting (Rec.)** | Vercel or Netlify |

---

## 🗄️ Database Schema (Supabase)

The Supabase PostgreSQL database consists of the following relational tables:
- **`categories`**: Menu categories (e.g., Hot Classics, Cold Brews).
- **`menu_items`**: Beverage details (`name`, `description`, `price`, `image_url`, `category_id`).
- **`orders`**: Order header (`customer_name`, `phone`, `order_type`, `total_amount`, `status`).
- **`order_items`**: Individual line items linking to the `menu_items` and `orders` tables.
- **`contact_messages`**: Customer inquiries.

---

## 🚀 How to Run This Project Locally

### 1. Clone the Repository
```bash
git clone https://github.com/Aizaz-Naveed/Brew_Haven.git
cd Brew_Haven
```

### 2. Add Supabase Credentials
Create a `js/supabase-config.js` file in the `js` directory and add your Supabase URL and Anon Key:
```javascript
const SUPABASE_URL = "your_supabase_project_url";
const SUPABASE_ANON_KEY = "your_supabase_anon_key";

window.SUPABASE_CONFIG = {
    url: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY
};
```

### 3. Run a Local Server
Because this application uses ES6 modules and Supabase API calls, it must be served over HTTP. Browsers block these requests on `file://` protocols.

```bash
# Using Python (Recommended)
python -m http.server 8000
```
*(Alternatively, use the "Live Server" extension in VS Code).*

### 4. Open in Browser
Open `http://localhost:8000` in your browser.

---

## 👨‍💻 Author

**Muhammad Aizaz Naveed**
- GitHub: [Aizaz-Naveed](https://github.com/Aizaz-Naveed)
- LinkedIn: [Muhammad Aizaz](https://www.linkedin.com/in/muhammad-aizaz-7118bb405/)

⭐ *If you found this project useful, please consider giving it a star!*
