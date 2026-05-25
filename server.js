require('dotenv').config();
const express = require('express');
const cors = require('cors');
const paymentRoutes = require('./routes/paymentRoutes');

const app = express();
const PORT = process.env.PORT || 5000;

// Configurable production CORS support
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',')
  : [];

const corsOptions = {
  origin: function (origin, callback) {
    // Permit standard localhost, empty origins (like Postman / mobile requests), and explicitly listed frontends
    if (!origin || allowedOrigins.indexOf(origin) !== -1 || allowedOrigins.length === 0) {
      callback(null, true);
    } else {
      callback(new Error('Cross-Origin Request Blocked by CORS Protection Policy.'));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  credentials: true
};

app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Healthy healthcheck ping
app.get('/health', (req, res) => {
  res.json({
    status: 'ACTIVE',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    service: 'Flipkart-Cashfree Integration Gateway'
  });
});

// Mount production APIs
app.use('/api', paymentRoutes);

// Detailed Catch-all fallbacks
app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: `Endpoint ${req.method} ${req.url} was not detected on the Cashfree payment gateway server.`
  });
});

app.use((err, req, res, next) => {
  console.error('[UNCAUGHT EXCEPTION ON BACKEND]:', err);
  res.status(500).json({
    success: false,
    message: err.message || 'Server Exception occurred.'
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log('===================================================');
  console.log(` FLIPKART CASHFREE GTW RUNNING ON PORT: ${PORT}`);
  console.log(` HEALTHCHECK URL  : http://localhost:${PORT}/health`);
  console.log(` CREATE ORDER API : http://localhost:${PORT}/api/create-order`);
  console.log(` VERIFY PMT API  : http://localhost:${PORT}/api/verify-payment`);
  console.log(` ENVIRONMENT      : ${process.env.CASHFREE_ENV || 'PRODUCTION'}`);
  console.log('===================================================');
});
