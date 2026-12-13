import { calculateCartTotals } from '../config/fees';

const MOCK_USERS_KEY = 'mock_food_users_v1';
const MOCK_ORDERS_KEY = 'mock_food_orders_v1';
const MOCK_IDEMPOTENCY_KEY = 'mock_food_idempotency_v1';

// Demo status advancement: Processing (0-20s) -> Out for Delivery (20-40s) -> Delivered (40s+)
const STAGE_INTERVAL_MS = 20_000;

const MOCK_VENDORS = [
  {
    _id: 'rest-dakshin-spice',
    firmName: 'Dakshin Spice Tiffins',
    image: '/assets/item/Dosa.webp',
    offer: '20% OFF UPTO ₹100',
    region: ['South-Indian'],
    area: 'Boring Road, Patna',
    deliveryTime: '20–30 mins',
  },
  {
    _id: 'rest-punjab-tandoor',
    firmName: 'Royal Paratha & Tandoor',
    image: '/assets/item/Paratha.webp',
    offer: 'FREE DELIVERY ABOVE ₹299',
    region: ['North-Indian'],
    area: 'Kankarbagh, Patna',
    deliveryTime: '25–35 mins',
  },
  {
    _id: 'rest-morning-bowl',
    firmName: 'Patna Morning Bowl',
    image: '/assets/item/Poha.webp',
    offer: 'FLAT ₹50 OFF',
    region: ['North-Indian', 'South-Indian'],
    area: 'Fraser Road, Patna',
    deliveryTime: '15–25 mins',
  },
  {
    _id: 'rest-golden-bakehouse',
    firmName: 'Golden Crumb Bakehouse',
    image: '/assets/item/Pancake.webp',
    offer: '15% OFF ON DESSERTS',
    region: ['Bakery'],
    area: 'Bailey Road, Patna',
    deliveryTime: '25–35 mins',
  },
  {
    _id: 'rest-wok-express',
    firmName: 'Wok & Noodle Express',
    image: '/assets/item/Bonda.webp',
    offer: 'COMBO STARTING ₹199',
    region: ['Chinese'],
    area: 'Rajendra Nagar, Patna',
    deliveryTime: '30–40 mins',
  },
  {
    _id: 'rest-udupi-bhavan',
    firmName: 'Udupi Heritage Kitchen',
    image: '/assets/item/Idli.webp',
    offer: '10% OFF ALL TIFFINS',
    region: ['South-Indian'],
    area: 'Patliputra Colony, Patna',
    deliveryTime: '20–30 mins',
  },
];

const MOCK_PRODUCTS_BY_FIRM = {
  'rest-dakshin-spice': [
    {
      _id: 'prod-masala-dosa',
      productName: 'Ghee Roast Masala Dosa',
      price: 145,
      description: 'Crisp fermented rice crepe roasted in pure ghee with spiced potato filling, coconut chutney, and sambar.',
      image: '/assets/item/Dosa.webp',
      bestSeller: true,
      isAvailable: true,
    },
    {
      _id: 'prod-medu-vada',
      productName: 'Crispy Medu Vada (2 pcs)',
      price: 95,
      description: 'Golden lentil fritters with a fluffy center served hot with spicy red chutney and sambar.',
      image: '/assets/item/Vada.webp',
      bestSeller: true,
      isAvailable: true,
    },
    {
      _id: 'prod-steamed-idli',
      productName: 'Soft Mallige Idli (3 pcs)',
      price: 85,
      description: 'Steamed jasmine-soft rice cakes paired with freshly ground coconut chutney and drumstick sambar.',
      image: '/assets/item/Idli.webp',
      bestSeller: false,
      isAvailable: true,
    },
    {
      _id: 'prod-mysore-bonda',
      productName: 'Mysore Bonda Platter',
      price: 110,
      description: 'Warm, airy yogurt-spiced fritters with ginger-chili notes. Currently sold out for this batch.',
      image: '/assets/item/Bonda.webp',
      bestSeller: false,
      isAvailable: false,
    },
  ],
  'rest-punjab-tandoor': [
    {
      _id: 'prod-aloo-paratha',
      productName: 'Tandoori Aloo Paratha Combo',
      price: 165,
      description: 'Two stuffed whole-wheat parathas topped with white butter, served with curd and homemade mango pickle.',
      image: '/assets/item/Paratha.webp',
      bestSeller: true,
      isAvailable: true,
    },
    {
      _id: 'prod-poori-bhaji',
      productName: 'Puffed Poori & Aloo Sabzi',
      price: 140,
      description: 'Four golden puffed pooris served alongside slow-simmered cumin potato curry.',
      image: '/assets/item/Poori.webp',
      bestSeller: true,
      isAvailable: true,
    },
    {
      _id: 'prod-paneer-paratha',
      productName: 'Stuffed Paneer Paratha',
      price: 195,
      description: 'Fresh grated cottage cheese, green chilies, and coriander folded inside a crisp griddle paratha.',
      image: '/assets/item/Paratha.webp',
      bestSeller: false,
      isAvailable: false,
    },
  ],
  'rest-morning-bowl': [
    {
      _id: 'prod-indori-poha',
      productName: 'Indori Poha with Ratlami Sev',
      price: 90,
      description: 'Fluffy flattened rice tempered with curry leaves, peanuts, pomegranate, lemon, and crunchy sev.',
      image: '/assets/item/Poha.webp',
      bestSeller: true,
      isAvailable: true,
    },
    {
      _id: 'prod-fresh-juice',
      productName: 'Cold-Pressed Valencia Orange Juice',
      price: 120,
      description: '100% freshly pressed citrus juice with zero added sugar or preservatives.',
      image: '/assets/item/Juice.webp',
      bestSeller: true,
      isAvailable: true,
    },
    {
      _id: 'prod-poori-halwa',
      productName: 'Sunday Poori & Sooji Halwa',
      price: 155,
      description: 'Comfort breakfast plate with warm ghee halwa and piping hot pooris.',
      image: '/assets/item/Poori.webp',
      bestSeller: false,
      isAvailable: true,
    },
  ],
  'rest-golden-bakehouse': [
    {
      _id: 'prod-maple-pancake',
      productName: 'Honey Butter Pancake Stack',
      price: 210,
      description: 'Three fluffy buttermilk pancakes drizzled with wildflower honey and toasted almonds.',
      image: '/assets/item/Pancake.webp',
      bestSeller: true,
      isAvailable: true,
    },
    {
      _id: 'prod-berry-juice',
      productName: 'Watermelon Mint Cooler',
      price: 115,
      description: 'Chilled seasonal watermelon pressed with garden mint and black salt.',
      image: '/assets/item/Juice.webp',
      bestSeller: false,
      isAvailable: true,
    },
  ],
  'rest-wok-express': [
    {
      _id: 'prod-chili-bonda',
      productName: 'Crispy Veg Manchurian Balls',
      price: 180,
      description: 'Crunchy vegetable dumplings tossed in a garlicky soy-chili wok glaze.',
      image: '/assets/item/Bonda.webp',
      bestSeller: true,
      isAvailable: true,
    },
    {
      _id: 'prod-hakka-combo',
      productName: 'Smoky Street Hakka Noodles',
      price: 199,
      description: 'Wok-tossed noodles with julienned bell peppers, spring onion, and toasted sesame.',
      image: '/assets/item/Paratha.webp',
      bestSeller: true,
      isAvailable: true,
    },
  ],
  'rest-udupi-bhavan': [
    {
      _id: 'prod-ghee-idli',
      productName: 'Podi Ghee Button Idli',
      price: 125,
      description: 'Mini steamed idlis tossed in aromatic roasted gun-powder spice and melted ghee.',
      image: '/assets/item/Idli.webp',
      bestSeller: true,
      isAvailable: true,
    },
    {
      _id: 'prod-rava-dosa',
      productName: 'Onion Rava Dosa',
      price: 155,
      description: 'Lacy semolina crisp dosa studded with caramelized onions, green chili, and black pepper.',
      image: '/assets/item/Dosa.webp',
      bestSeller: true,
      isAvailable: true,
    },
  ],
};

function delay() {
  const ms = 500 + Math.floor(Math.random() * 300); // 500-800ms realistic latency
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in private mode
  }
}

function parseBody(data) {
  if (!data) return {};
  if (typeof data === 'string') {
    try {
      return JSON.parse(data);
    } catch {
      return {};
    }
  }
  return data;
}

function makeResponse(config, status, data) {
  return {
    data,
    status,
    statusText: status >= 200 && status < 300 ? 'OK' : 'Error',
    headers: { 'content-type': 'application/json', 'x-mock-api': 'true' },
    config,
    request: {},
  };
}

function makeError(config, status, message) {
  const error = new Error(message);
  error.config = config;
  error.response = makeResponse(config, status, {
    success: false,
    message,
    data: null,
  });
  return Promise.reject(error);
}

function getAllProductsMap() {
  const map = new Map();
  Object.entries(MOCK_PRODUCTS_BY_FIRM).forEach(([firmId, list]) => {
    list.forEach((p) => map.set(p._id, { ...p, firmId }));
  });
  return map;
}

function getUserFromAuthHeader(config) {
  const header =
    config.headers?.Authorization ||
    config.headers?.authorization ||
    (typeof config.headers?.get === 'function' ? config.headers.get('Authorization') : '');
  const token = typeof header === 'string' ? header.replace(/^Bearer\s+/i, '').trim() : '';
  if (!token) return null;

  const users = readJson(MOCK_USERS_KEY, []);
  const found = users.find((u) => u.token === token);
  if (found) return found;

  // Fallback for pre-existing token in storage during mock switch
  if (token.startsWith('mock-jwt-')) {
    return {
      id: 'mock-user-demo',
      username: 'Guest Foodie',
      email: 'demo@cravelocal.app',
      role: 'customer',
      token,
    };
  }
  return null;
}

/**
 * Automatically advances mock order status every ~20 seconds:
 * Processing -> Out for Delivery -> Delivered
 * (Only when payment is confirmed or COD, and not Cancelled)
 */
function advanceMockOrderStatus(order) {
  if (!order) return order;
  if (order.status === 'Cancelled' || order.status === 'Delivered') {
    return order;
  }
  // Do not advance unpaid online Razorpay orders until payment is verified
  if (order.paymentMethod === 'RAZORPAY' && order.paymentStatus !== 'Paid') {
    return order;
  }

  const startMs = new Date(order.statusClockStart || order.createdAt).getTime();
  const elapsed = Date.now() - startMs;

  if (elapsed >= STAGE_INTERVAL_MS * 2) {
    return { ...order, status: 'Delivered', updatedAt: new Date().toISOString() };
  }
  if (elapsed >= STAGE_INTERVAL_MS) {
    return { ...order, status: 'Out for Delivery', updatedAt: new Date().toISOString() };
  }
  return order;
}

function readOrdersWithProgression() {
  const stored = readJson(MOCK_ORDERS_KEY, []);
  let changed = false;
  const updated = stored.map((order) => {
    const next = advanceMockOrderStatus(order);
    if (next.status !== order.status) changed = true;
    return next;
  });
  if (changed) {
    writeJson(MOCK_ORDERS_KEY, updated);
  }
  return updated;
}

function parseUrlAndParams(config) {
  const rawUrl = config.url || '/';
  const [pathname, queryString] = rawUrl.split('?');
  const params = new URLSearchParams(queryString || '');
  if (config.params && typeof config.params === 'object') {
    Object.entries(config.params).forEach(([k, v]) => {
      if (v !== undefined && v !== null) params.set(k, String(v));
    });
  }
  return { pathname, params };
}

/**
 * Single-file Axios mock adapter implementing customer API_CONTRACT.md endpoints.
 * Activated only when VITE_USE_MOCK=true.
 */
export async function mockAxiosAdapter(config) {
  await delay();

  if (config.signal?.aborted) {
    const err = new Error('canceled');
    err.code = 'ERR_CANCELED';
    return Promise.reject(err);
  }

  const method = (config.method || 'get').toUpperCase();
  const { pathname, params } = parseUrlAndParams(config);
  const body = parseBody(config.data);

  // ---------------- AUTH ----------------
  if (method === 'POST' && pathname === '/api/auth/register') {
    const { username, email, password } = body;
    if (!username || !email || !password) {
      return makeError(config, 400, 'Please fill in name, email, and password.');
    }
    const users = readJson(MOCK_USERS_KEY, []);
    const exists = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (exists) {
      return makeError(config, 409, 'An account with this email already exists.');
    }
    const token = `mock-jwt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const newUser = {
      id: `user-${Date.now()}`,
      username: username.trim(),
      email: email.trim().toLowerCase(),
      password,
      role: 'customer',
      token,
    };
    writeJson(MOCK_USERS_KEY, [...users, newUser]);
    const { password: _pw, token: _t, ...publicUser } = newUser;
    return makeResponse(config, 201, {
      success: true,
      message: 'Account created! Welcome to CraveLocal.',
      data: { token, user: publicUser },
    });
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const { email, password } = body;
    if (!email || !password) {
      return makeError(config, 400, 'Email and password are required.');
    }
    const users = readJson(MOCK_USERS_KEY, []);
    const found = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());

    if (!found || found.password !== password) {
      return makeError(config, 401, 'Invalid email or password');
    }

    const { password: _pw, token, ...publicUser } = found;
    return makeResponse(config, 200, {
      success: true,
      message: 'Signed in successfully.',
      data: { token, user: publicUser },
    });
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const user = getUserFromAuthHeader(config);
    if (!user) {
      return makeError(config, 401, 'Session expired. Please sign in again.');
    }
    const { password: _pw, token: _t, ...publicUser } = user;
    return makeResponse(config, 200, {
      success: true,
      message: 'User profile loaded.',
      data: { user: publicUser },
    });
  }

  // ---------------- VENDORS & PRODUCTS ----------------
  if (method === 'GET' && pathname === '/api/vendors') {
    const list = params.get('order') === 'desc' ? [...MOCK_VENDORS] : [...MOCK_VENDORS].reverse();
    return makeResponse(config, 200, {
      success: true,
      message: 'Vendors fetched successfully.',
      data: { vendors: list },
    });
  }

  const vendorByIdMatch = pathname.match(/^\/api\/vendors\/([^/]+)$/);
  if (method === 'GET' && vendorByIdMatch) {
    const vendorId = decodeURIComponent(vendorByIdMatch[1]);
    const vendor = MOCK_VENDORS.find((v) => v._id === vendorId);
    if (!vendor) {
      return makeError(config, 404, 'Restaurant not found.');
    }
    return makeResponse(config, 200, {
      success: true,
      message: 'Vendor fetched successfully.',
      data: { vendor },
    });
  }

  const productMatch = pathname.match(/^\/api\/products\/([^/]+)$/);
  if (method === 'GET' && productMatch) {
    const firmId = decodeURIComponent(productMatch[1]);
    const products = MOCK_PRODUCTS_BY_FIRM[firmId] || [];
    return makeResponse(config, 200, {
      success: true,
      message: 'Products fetched successfully.',
      data: { products },
    });
  }

  // ---------------- ORDERS (AUTH REQUIRED) ----------------
  if (method === 'POST' && pathname === '/api/orders') {
    const user = getUserFromAuthHeader(config);
    if (!user) {
      return makeError(config, 401, 'Please sign in to place an order.');
    }

    // Idempotency protection against duplicate clicks
    const idempotencyKey =
      config.headers?.['Idempotency-Key'] || config.headers?.['idempotency-key'];
    if (idempotencyKey) {
      const cache = readJson(MOCK_IDEMPOTENCY_KEY, {});
      if (cache[idempotencyKey]) {
        return makeResponse(config, 200, cache[idempotencyKey]);
      }
    }

    const { restaurantId, items = [], address, paymentMethod = 'COD' } = body;
    if (!Array.isArray(items) || items.length === 0) {
      return makeError(config, 400, 'Your cart is empty. Please add items before ordering.');
    }
    if (!address?.name || !address?.phone || !address?.line1 || !address?.city || !address?.pincode) {
      return makeError(config, 400, 'Please provide a complete delivery address.');
    }

    const vendor = MOCK_VENDORS.find((v) => v._id === restaurantId);
    const productMap = getAllProductsMap();

    const resolvedItems = items.map((entry) => {
      const catalog = productMap.get(entry.productId);
      const quantity = Math.max(1, Math.floor(Number(entry.quantity) || 1));
      return {
        productId: entry.productId,
        productName: catalog?.productName || entry.productName || 'Fresh Dish',
        price: catalog ? catalog.price : Number(entry.price) || 120,
        image: catalog?.image || entry.image || '',
        quantity,
      };
    });

    const rawSubtotal = resolvedItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
    const totals = calculateCartTotals(rawSubtotal);

    const nowIso = new Date().toISOString();
    const orderId = `ORD-${Date.now().toString(36).toUpperCase()}`;
    const isRazorpay = paymentMethod === 'RAZORPAY';
    const razorpayOrder = isRazorpay
      ? {
          id: `order_mock_${Date.now()}`,
          amount: Math.round(totals.estimatedTotal * 100), // paise
          currency: 'INR',
        }
      : undefined;

    const newOrder = {
      _id: orderId,
      userId: user.id,
      restaurantId: restaurantId || vendor?._id || 'rest-local',
      restaurantName: vendor?.firmName || 'Local Kitchen',
      items: resolvedItems,
      address,
      paymentMethod: isRazorpay ? 'RAZORPAY' : 'COD',
      paymentStatus: 'Pending',
      status: 'Processing',
      subtotal: totals.subtotal,
      deliveryFee: totals.deliveryFee,
      gstAmount: totals.gstAmount,
      totalAmount: totals.estimatedTotal,
      estimatedDelivery: vendor?.deliveryTime || '30–40 mins',
      razorpayOrderId: razorpayOrder?.id || '',
      createdAt: nowIso,
      updatedAt: nowIso,
      statusClockStart: nowIso,
    };

    const existingOrders = readJson(MOCK_ORDERS_KEY, []);
    writeJson(MOCK_ORDERS_KEY, [newOrder, ...existingOrders]);

    const responsePayload = {
      success: true,
      message: isRazorpay ? 'Payment order initialized.' : 'Order placed successfully!',
      data: {
        order: newOrder,
        ...(razorpayOrder ? { razorpayOrder } : {}),
      },
    };

    if (idempotencyKey) {
      const cache = readJson(MOCK_IDEMPOTENCY_KEY, {});
      cache[idempotencyKey] = responsePayload;
      writeJson(MOCK_IDEMPOTENCY_KEY, cache);
    }

    return makeResponse(config, 201, responsePayload);
  }

  if (method === 'GET' && pathname === '/api/orders/my') {
    const user = getUserFromAuthHeader(config);
    if (!user) {
      return makeError(config, 401, 'Please sign in to view your orders.');
    }

    const page = Math.max(1, parseInt(params.get('page') || '1', 10) || 1);
    const requestedLimit = parseInt(params.get('limit') || '20', 10) || 20;
    const limit = Math.min(50, Math.max(1, requestedLimit));

    const allOrders = readOrdersWithProgression().filter(
      (o) => !o.userId || o.userId === user.id
    );
    const total = allOrders.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const start = (page - 1) * limit;
    const paginated = allOrders.slice(start, start + limit);

    return makeResponse(config, 200, {
      success: true,
      message: 'Orders fetched successfully.',
      data: {
        items: paginated,
        page,
        limit,
        total,
        totalPages,
      },
    });
  }

  const cancelMatch = pathname.match(/^\/api\/orders\/([^/]+)\/cancel$/);
  if ((method === 'PATCH' || method === 'POST') && cancelMatch) {
    const user = getUserFromAuthHeader(config);
    if (!user) {
      return makeError(config, 401, 'Please sign in to cancel an order.');
    }
    const orderId = decodeURIComponent(cancelMatch[1]);
    const orders = readOrdersWithProgression();
    const idx = orders.findIndex((o) => o._id === orderId);
    if (idx === -1) {
      return makeError(config, 404, 'Order not found.');
    }
    if (orders[idx].status !== 'Processing') {
      return makeError(config, 400, 'Orders can only be cancelled while still Processing.');
    }

    const updatedOrder = {
      ...orders[idx],
      status: 'Cancelled',
      paymentStatus: orders[idx].paymentStatus === 'Paid' ? 'Refund Initiated' : 'Cancelled',
      updatedAt: new Date().toISOString(),
    };
    orders[idx] = updatedOrder;
    writeJson(MOCK_ORDERS_KEY, orders);

    return makeResponse(config, 200, {
      success: true,
      message: 'Order cancelled successfully.',
      data: { order: updatedOrder },
    });
  }

  const switchCodMatch = pathname.match(/^\/api\/orders\/([^/]+)\/payment-method$/);
  if ((method === 'PATCH' || method === 'POST') && switchCodMatch) {
    const user = getUserFromAuthHeader(config);
    if (!user) {
      return makeError(config, 401, 'Please sign in to update payment method.');
    }
    const orderId = decodeURIComponent(switchCodMatch[1]);
    const orders = readOrdersWithProgression();
    const idx = orders.findIndex((o) => o._id === orderId);
    if (idx === -1) {
      return makeError(config, 404, 'Order not found.');
    }
    if (orders[idx].paymentStatus === 'Paid') {
      return makeError(config, 400, 'This order is already paid.');
    }

    const nowIso = new Date().toISOString();
    const updatedOrder = {
      ...orders[idx],
      paymentMethod: 'COD',
      paymentStatus: 'Pending',
      status: 'Processing',
      statusClockStart: nowIso,
      updatedAt: nowIso,
    };
    orders[idx] = updatedOrder;
    writeJson(MOCK_ORDERS_KEY, orders);

    return makeResponse(config, 200, {
      success: true,
      message: 'Switched to Cash on Delivery! Your order is confirmed.',
      data: { order: updatedOrder },
    });
  }

  const orderByIdMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
  if (method === 'GET' && orderByIdMatch) {
    const user = getUserFromAuthHeader(config);
    if (!user) {
      return makeError(config, 401, 'Please sign in to track this order.');
    }
    const orderId = decodeURIComponent(orderByIdMatch[1]);
    const orders = readOrdersWithProgression();
    const found = orders.find((o) => o._id === orderId);
    if (!found) {
      return makeError(config, 404, 'We could not find that order.');
    }
    return makeResponse(config, 200, {
      success: true,
      message: 'Order fetched successfully.',
      data: { order: found },
    });
  }

  // ---------------- PAYMENT ----------------
  if (method === 'POST' && pathname === '/api/payment/retry') {
    const user = getUserFromAuthHeader(config);
    if (!user) {
      return makeError(config, 401, 'Please sign in to retry payment.');
    }
    const { orderId } = body;
    const orders = readOrdersWithProgression();
    const idx = orders.findIndex((o) => o._id === orderId);
    if (idx === -1) {
      return makeError(config, 404, 'Order not found for payment retry.');
    }
    if (orders[idx].paymentStatus === 'Paid') {
      return makeError(config, 400, 'This order has already been paid.');
    }

    const razorpayOrder = {
      id: `order_mock_retry_${Date.now()}`,
      amount: Math.round(orders[idx].totalAmount * 100),
      currency: 'INR',
    };
    orders[idx] = {
      ...orders[idx],
      razorpayOrderId: razorpayOrder.id,
      updatedAt: new Date().toISOString(),
    };
    writeJson(MOCK_ORDERS_KEY, orders);

    return makeResponse(config, 200, {
      success: true,
      message: 'Fresh Razorpay payment session ready.',
      data: { order: orders[idx], razorpayOrder },
    });
  }

  if (method === 'POST' && pathname === '/api/payment/verify') {
    const user = getUserFromAuthHeader(config);
    if (!user) {
      return makeError(config, 401, 'Please sign in to verify payment.');
    }
    const { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;
    if (!orderId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return makeError(config, 400, 'Missing payment verification details.');
    }

    const orders = readOrdersWithProgression();
    const idx = orders.findIndex((o) => o._id === orderId);
    if (idx === -1) {
      return makeError(config, 404, 'Order not found.');
    }

    const nowIso = new Date().toISOString();
    const updatedOrder = {
      ...orders[idx],
      paymentMethod: 'RAZORPAY',
      paymentStatus: 'Paid',
      status: 'Processing',
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      statusClockStart: nowIso,
      updatedAt: nowIso,
    };
    orders[idx] = updatedOrder;
    writeJson(MOCK_ORDERS_KEY, orders);

    return makeResponse(config, 200, {
      success: true,
      message: 'Payment verified! Your order is confirmed.',
      data: { order: updatedOrder },
    });
  }

  return makeError(config, 404, `Mock endpoint not implemented: ${method} ${pathname}`);
}
