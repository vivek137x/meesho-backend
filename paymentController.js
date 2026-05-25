const { Cashfree, CFEnvironment } = require('cashfree-pg');
const crypto = require('crypto');

// Lazy initialize Cashfree SDK
let cashfreeInstance = null;

const getCashfree = () => {
  if (cashfreeInstance) return cashfreeInstance;

  const appId = (process.env.CASHFREE_APP_ID || '12819579c067580ea7aa4cac3ce7591821').trim();
  const secretKey = (process.env.CASHFREE_SECRET_KEY || 'cfsk_ma_prod_c6567ced394e015447165a80863a70dd_3ac6ec21').trim();
  const cfEnv = (process.env.CASHFREE_ENV || 'PRODUCTION').trim().toUpperCase();

  const isProd = cfEnv === 'PRODUCTION' || secretKey.startsWith('cfsk_ma_prod');
  const env = isProd ? CFEnvironment.PRODUCTION : CFEnvironment.SANDBOX;

  // Initialize values static property on class for legacy SDK fallback paths
  Cashfree.XClientId = appId;
  Cashfree.XClientSecret = secretKey;
  Cashfree.XEnvironment = isProd ? "PRODUCTION" : "SANDBOX";

  console.log(`[CASHFREE STANDALONE] Initializing. Env: ${Cashfree.XEnvironment}, AppID: ${appId}`);
  cashfreeInstance = new Cashfree(env, appId, secretKey);
  return cashfreeInstance;
};

/**
 * Creates an order on Cashfree checkout & returns session details for mobile web auto-redirection
 */
exports.createOrder = async (req, res) => {
  try {
    const { amount, phone, fullName, email } = req.body;

    if (!amount) {
      return res.status(400).json({
        success: false,
        message: 'Order amount is required.'
      });
    }

    const finalAmount = Number(amount);
    if (isNaN(finalAmount) || finalAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Amount must be a positive number.'
      });
    }

    // Clean Phone number to ensure 10-digits
    const rawPhone = String(phone || '9999999999').trim().replace(/\D/g, '');
    let cleanPhone = rawPhone;
    if (cleanPhone.length > 10) cleanPhone = cleanPhone.slice(-10);
    if (cleanPhone.length < 10) cleanPhone = '9999999999';

    const orderId = `ord_cf_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const host = req.headers.origin || 'http://localhost:3000';
    const returnUrl = `${host}/?order_id={order_id}`;

    const pgCreateOrderRequest = {
      order_id: orderId,
      order_amount: finalAmount,
      order_currency: 'INR',
      customer_details: {
        customer_id: `cust_${Date.now()}`,
        customer_phone: cleanPhone,
        customer_name: (fullName || 'Valued Flipkart Customer').trim(),
        customer_email: (email || 'customer@gmail.com').trim()
      },
      order_meta: {
        return_url: returnUrl
      },
      order_note: 'Production Flipkart Checkout Purchase'
    };

    console.log('[CASHFREE STANDALONE] Triggering PGCreateOrder on Cashfree Server:', pgCreateOrderRequest);
    const cashfree = getCashfree();
    const response = await cashfree.PGCreateOrder(pgCreateOrderRequest);
    
    if (!response || !response.data) {
      return res.status(500).json({
        success: false,
        message: 'Empty response returned from Cashfree server.'
      });
    }

    const orderResponse = response.data;
    if (!orderResponse.payment_session_id) {
      return res.status(500).json({
        success: false,
        message: 'No active payment_session_id returned from Cashfree server.',
        details: orderResponse
      });
    }

    console.log('[CASHFREE STANDALONE] Order Created successfully:', orderResponse.cf_order_id);
    return res.json({
      success: true,
      order_id: orderId,
      cf_order_id: orderResponse.cf_order_id,
      payment_session_id: orderResponse.payment_session_id,
      environment: Cashfree.XEnvironment
    });

  } catch (err) {
    console.error('[CASHFREE STANDALONE CREATE ORDER FAILED]', err.response?.data || err);
    return res.status(500).json({
      success: false,
      message: err.message || 'Exception during Cashfree Order generation.',
      error: err.response?.data || err
    });
  }
};

/**
 * Handles Webhook or client verification request
 */
exports.verifyPayment = async (req, res) => {
  try {
    const { order_id } = req.body;

    if (!order_id) {
      return res.status(400).json({
        success: false,
        message: 'order_id is required for verification.'
      });
    }

    console.log(`[CASHFREE STANDALONE] Fetching payment details for order_id: ${order_id}`);
    const cashfree = getCashfree();
    const response = await cashfree.PGFetchOrder(order_id);

    if (!response || !response.data) {
      return res.status(404).json({
        success: false,
        message: 'Order trace not found on Cashfree payments gateway.'
      });
    }

    const orderData = response.data;
    const isPaid = orderData.order_status === 'PAID';

    return res.json({
      success: true,
      order_id: order_id,
      order_status: orderData.order_status,
      payment_status: isPaid ? 'SUCCESS' : 'PENDING_OR_FAILED',
      amount_paid: orderData.order_amount,
      currency: orderData.order_currency,
      details: orderData
    });

  } catch (err) {
    console.error('[CASHFREE STANDALONE VERIFY PAYMENT FAILED]', err.response?.data || err);
    return res.status(500).json({
      success: false,
      message: err.message || 'Exception during payment verification.',
      error: err.response?.data || err
    });
  }
};
