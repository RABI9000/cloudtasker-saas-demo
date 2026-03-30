# CloudTasker SaaS (Practical Stack)

This repository is configured for the exact modern SaaS stack: **Vercel** (Frontend) + **Render** (Backend) + **MongoDB Atlas** (Database).

## Folder Structure

- `frontend/`: The static HTML, CSS, and JS (No build step required).
- `backend/`: The Node.js + Express + Mongoose server.

---

## Deployment Instructions

### 1. Database (MongoDB Atlas)
1. Go to [MongoDB Atlas](https://www.mongodb.com/cloud/atlas/register) and create a free cluster.
2. Create a Database User and remember the password.
3. Allow Network Access from anywhere (`0.0.0.0/0`).
4. Get your Connection String (URI). It will look like: 
   `mongodb+srv://<user>:<password>@cluster0...`

### 2. Backend (Render)
1. Push this entire project to a GitHub repository.
2. Go to [Render.com](https://render.com/) and create a new **Web Service**.
3. Connect your GitHub repo.
4. Set the **Root Directory** to `backend`.
5. Set Build Command to `npm install` and Start Command to `node server.js`.
6. Add Environment Variables:
   - `MONGODB_URI` = (Your Atlas connection string)
   - `JWT_SECRET` = (Any strong random string)
   - `FRONTEND_URL` = (We will come back and set this after Vercel gives you your URL)
7. Deploy! Copy the `*.onrender.com` URL.

### 3. Frontend (Vercel)
1. Open `frontend/app.js` and update `RENDER_API_URL` (Line 4) to your new Render Backend URL:
   ```javascript
   const RENDER_API_URL = 'https://your-service-name.onrender.com/api';
   ```
2. Commit and push the file.
3. Go to [Vercel.com](https://vercel.com/) and create a **New Project**.
4. Import your GitHub repository.
5. Set the **Root Directory** to `frontend`.
6. Click **Deploy**. Vercel will instantly host it and give you a free, auto-HTTPS domain!

> **Final Step:** Don't forget to go back to Render, add your new Vercel URL as the `FRONTEND_URL` environment variable, and redeploy the backend so CORS allows your frontend to connect!

---

## Developing Locally
If you want to run the new separated stack on your Mac:

1. **Start the Backend:**
   ```bash
   cd backend
   npm install
   # Create a .env file based on .env.example with your MongoDB URI
   npm run dev
   ```

2. **Start the Frontend:**
   You can just open `frontend/index.html` in your browser (or use VS Code Live Server). The frontend automatically detects it is running locally and points to `http://localhost:3000/api`.
