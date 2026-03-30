require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const Tenant = require('./models/Tenant');
const User = require('./models/User');
const Task = require('./models/Task');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_saas_key_123';

// Middleware
app.use(express.json());
// Allow requests from React/Vanilla frontend on Vercel or localhost
app.use(cors({
  origin: process.env.FRONTEND_URL || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
}));

// -----------------------------------------------------------------------------
// Database Connection (MongoDB Atlas)
// -----------------------------------------------------------------------------
if (!process.env.MONGODB_URI) {
  console.warn("⚠️ WARNING: MONGODB_URI is not set. The server won't connect to Atlas database.");
} else {
  mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('✅ Connected to MongoDB Atlas'))
    .catch((err) => console.error('❌ MongoDB Connection Error:', err));
}

// -----------------------------------------------------------------------------
// SaaS Subscription Plans
// -----------------------------------------------------------------------------
const PLAN_LIMITS = {
  free: { maxTasks: 10, maxUsers: 2 },
  pro: { maxTasks: 100, maxUsers: 10 },
  enterprise: { maxTasks: 999999, maxUsers: 999999 }
};

// -----------------------------------------------------------------------------
// Authentication Middleware
// -----------------------------------------------------------------------------
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ error: 'Access token required' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
}

// -----------------------------------------------------------------------------
// Auth Routes
// -----------------------------------------------------------------------------
app.post('/api/auth/register', async (req, res) => {
  const { tenantName, email, password } = req.body;

  if (!tenantName || !email || !password) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  try {
    const existingTenant = await Tenant.findOne({ name: tenantName });
    if (existingTenant) return res.status(400).json({ error: 'Tenant name already exists' });

    const existingUser = await User.findOne({ email });
    if (existingUser) return res.status(400).json({ error: 'Email already registered' });

    // 1. Create Tenant
    const tenant = new Tenant({ name: tenantName, plan: 'free' });
    await tenant.save();

    // 2. Create Admin User
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = new User({
      tenantId: tenant._id,
      email,
      password: hashedPassword,
      role: 'admin'
    });
    await user.save();

    res.status(201).json({ message: 'Registration successful. You can now log in.' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error during registration' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;

  try {
    const user = await User.findOne({ email }).populate('tenantId');
    if (!user) return res.status(400).json({ error: 'Invalid email or password' });

    const validPassword = await bcrypt.compare(password, user.password);
    if (!validPassword) return res.status(400).json({ error: 'Invalid email or password' });

    // Include detailed Tenant info in JWT token (Standard SaaS isolation practice)
    const token = jwt.sign(
      { 
        userId: user._id, 
        tenantId: user.tenantId._id, 
        role: user.role, 
        email: user.email, 
        plan: user.tenantId.plan, 
        tenantName: user.tenantId.name 
      },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({ token, user: { email: user.email, role: user.role, tenantName: user.tenantId.name, plan: user.tenantId.plan } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Internal server error during login' });
  }
});

// -----------------------------------------------------------------------------
// Task Routes (Tenant Isolated)
// -----------------------------------------------------------------------------
app.get('/api/tasks', authenticateToken, async (req, res) => {
  try {
    const tasks = await Task.find({ tenantId: req.user.tenantId }).sort({ createdAt: -1 });
    res.json(tasks.map(t => ({ id: t._id, title: t.title, description: t.description, status: t.status, createdAt: t.createdAt }))); // Map _id to id for frontend compatibility
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

app.post('/api/tasks', authenticateToken, async (req, res) => {
  const { title, description } = req.body;
  
  try {
    // ENFORCE QUOTAS (SaaS Tier Logic)
    const tasksCount = await Task.countDocuments({ tenantId: req.user.tenantId });
    const planLimit = PLAN_LIMITS[req.user.plan].maxTasks;

    if (tasksCount >= planLimit) {
      return res.status(403).json({ error: `Task limit reached for ${req.user.plan} plan (${planLimit} max). Please upgrade.` });
    }

    const newTask = new Task({
      tenantId: req.user.tenantId,
      userId: req.user.userId,
      title,
      description
    });
    
    await newTask.save();
    res.status(201).json({ id: newTask._id, title: newTask.title, description: newTask.description, status: newTask.status, createdAt: newTask.createdAt });
  } catch (error) {
    res.status(500).json({ error: 'Failed to create task' });
  }
});

app.put('/api/tasks/:id', authenticateToken, async (req, res) => {
  const { status } = req.body;
  try {
    const task = await Task.findOneAndUpdate(
      { _id: req.params.id, tenantId: req.user.tenantId },
      { status },
      { new: true }
    );
    if (!task) return res.status(404).json({ error: 'Task not found or unauthorized' });
    res.json({ success: true, task });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update task' });
  }
});

app.delete('/api/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const task = await Task.findOneAndDelete({ _id: req.params.id, tenantId: req.user.tenantId });
    if (!task) return res.status(404).json({ error: 'Task not found or unauthorized' });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

// -----------------------------------------------------------------------------
// Billing & Stats Routes
// -----------------------------------------------------------------------------
app.get('/api/stats', authenticateToken, async (req, res) => {
  try {
    // Also re-verify current plan dynamically in case it changed
    const tenantInfo = await Tenant.findById(req.user.tenantId);
    if(!tenantInfo) return res.status(404).json({error: 'Tenant missing'});
    
    const [taskCount, userCount] = await Promise.all([
      Task.countDocuments({ tenantId: req.user.tenantId }),
      User.countDocuments({ tenantId: req.user.tenantId })
    ]);

    const limits = PLAN_LIMITS[tenantInfo.plan];

    res.json({
      plan: tenantInfo.plan,
      usage: { tasks: taskCount, users: userCount },
      limits: { tasks: limits.maxTasks, users: limits.maxUsers }
    });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

app.put('/api/billing/upgrade', authenticateToken, async (req, res) => {
  const { newPlan } = req.body;
  if (!['free', 'pro', 'enterprise'].includes(newPlan)) {
    return res.status(400).json({ error: 'Invalid plan selected' });
  }

  try {
    await Tenant.findByIdAndUpdate(req.user.tenantId, { plan: newPlan });
    res.json({ message: `Successfully upgraded to ${newPlan.toUpperCase()} plan!` });
  } catch (error) {
    res.status(500).json({ error: 'Failed to upgrade plan' });
  }
});

// -----------------------------------------------------------------------------
// Admin Analytics
// -----------------------------------------------------------------------------
app.get('/api/admin/tenants', async (req, res) => {
  try {
    const tenants = await Tenant.find().sort({ createdAt: -1 });
    
    // Aggregate counts mapped to tenants (Simple approach for demo)
    const result = await Promise.all(tenants.map(async t => {
      const task_count = await Task.countDocuments({ tenantId: t._id });
      const user_count = await User.countDocuments({ tenantId: t._id });
      return {
        id: t._id.toString().substring(0,8), // Short ID mapping
        name: t.name,
        plan: t.plan,
        created_at: t.createdAt,
        task_count,
        user_count
      };
    }));

    res.json(result);
  } catch(e) {
    res.status(500).json({error: 'Failed to fetch admin data'});
  }
});

// Start the Server
app.listen(PORT, () => {
  console.log(`Backend Server running on port ${PORT}`);
});
