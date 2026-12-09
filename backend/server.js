const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const dotenv = require('dotenv');
const { ensureSchemaMigrations } = require('./config/db');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5010;

// Security and utility middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

const allowedOrigins = [
  'http://localhost:3010',
  'http://127.0.0.1:3010',
  'https://adilabad.digitalcrowdtech.in',
  'http://adilabad.digitalcrowdtech.in',
  process.env.CLIENT_URL
].filter(Boolean);

app.use(cors({
  origin: function (origin, callback) {
    // allow requests with no origin (like mobile apps, curl, postman)
    if (!origin) return callback(null, true);
    if (allowedOrigins.indexOf(origin) !== -1 || process.env.NODE_ENV === 'development') {
      return callback(null, true);
    }
    return callback(new Error('CORS policy does not allow access from this origin.'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(morgan('dev'));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Serve uploaded media
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// General authenticated file upload (Avatars, Business photos, Rental items, etc.)
const upload = require('./middleware/uploadMiddleware');
const { verifyToken } = require('./middleware/authMiddleware');

app.post('/api/upload', verifyToken, upload.array('images', 10), (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, message: 'No images uploaded.' });
    }
    const uploadedUrls = req.files.map(file => `/uploads/${file.filename}`);
    return res.json({
      success: true,
      message: `${uploadedUrls.length} file(s) uploaded successfully.`,
      urls: uploadedUrls,
      url: uploadedUrls[0]
    });
  } catch (error) {
    console.error('Upload error:', error);
    return res.status(500).json({ success: false, message: 'File upload failed.' });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    app: 'Adilabad App REST API',
    location: 'Adilabad, Telangana',
    timestamp: new Date().toISOString()
  });
});

// Mount Routes
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/advertisements', require('./routes/advertisementRoutes'));
app.use('/api/businesses', require('./routes/businessRoutes'));
app.use('/api/events', require('./routes/eventRoutes'));
app.use('/api/categories', require('./routes/categoryRoutes'));
app.use('/api/banners', require('./routes/bannerRoutes'));
app.use('/api/favorites', require('./routes/favoriteRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/submissions', require('./routes/submissionRoutes'));
app.use('/api/v1/submissions', require('./routes/submissionRoutes'));
app.use('/api/bulk-import', require('./routes/universalImportRoutes'));

// Modular v1 Endpoints & Aliases
app.use('/api/v1/locations', require('./src/modules/locations/locationRoutes'));
app.use('/api/locations', require('./src/modules/locations/locationRoutes'));
app.use('/api/v1/rentals', require('./src/modules/rentals/rentalRoutes'));
app.use('/api/rentals', require('./src/modules/rentals/rentalRoutes'));
app.use('/api/v1/search', require('./src/modules/search/searchRoutes'));
app.use('/api/search', require('./src/modules/search/searchRoutes'));

app.use('/api', require('./routes/verticalRoutes'));
app.use('/api', require('./routes/publicRoutes'));

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `API endpoint ${req.method} ${req.originalUrl} not found.`
  });
});

// Central Error handler
app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  const status = err.status || 500;
  res.status(status).json({
    success: false,
    message: err.message || 'Internal server error.'
  });
});

app.listen(PORT, async () => {
  await ensureSchemaMigrations();
  console.log(`🚀 Adilabad App REST API server running on http://localhost:${PORT}`);
  console.log(`📡 Ready for web and future mobile app clients`);
});
