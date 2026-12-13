import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { width: 320, height: 740 },
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
];

const SCREENSHOT_DIR = path.resolve(process.cwd(), 'e2e/screenshots');

function ensureScreenshotDir() {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function seedMockSession(page) {
  const token = 'mock-jwt-responsive-test';
  const user = {
    id: 'mock-user-responsive',
    username: 'Priya',
    email: 'priya@cravelocal.app',
    role: 'customer',
  };
  const cart = {
    restaurantId: 'rest-dakshin-spice',
    restaurantName: 'Dakshin Spice Tiffins',
    items: [
      {
        productId: 'prod-ghee-dosa',
        productName: 'Mysore Ghee Roast Dosa',
        price: 145,
        quantity: 2,
        image: '/assets/item/Dosa.webp',
      },
    ],
  };
  const mockOrders = [
    {
      _id: 'ORD-RESP-1001',
      userId: user.id,
      restaurantId: 'rest-dakshin-spice',
      restaurantName: 'Dakshin Spice Tiffins',
      items: cart.items,
      address: {
        name: 'Priya',
        phone: '9876543210',
        line1: 'Flat 302, Sunrise Residency, Boring Road',
        city: 'Patna',
        pincode: '800001',
      },
      paymentMethod: 'COD',
      paymentStatus: 'Pending',
      status: 'Processing',
      subtotal: 290,
      deliveryFee: 40,
      gstAmount: 15,
      totalAmount: 345,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  await page.addInitScript(
    ({ authToken, authUser, cartState, orders }) => {
      localStorage.setItem('token', authToken);
      localStorage.setItem('auth_user', JSON.stringify(authUser));
      localStorage.setItem('mock_food_users_v1', JSON.stringify([{ ...authUser, token: authToken }]));
      localStorage.setItem('food_cart_v1', JSON.stringify(cartState));
      localStorage.setItem('mock_food_orders_v1', JSON.stringify(orders));
    },
    { authToken: token, authUser: user, cartState: cart, orders: mockOrders }
  );
}

async function assertNoHorizontalOverflow(page, label, viewportWidth) {
  // Wait for fonts and layout to settle
  await page.waitForTimeout(300);

  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    const overflowingImages = Array.from(document.querySelectorAll('img'))
      .filter((img) => {
        const rect = img.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        // Skip off-screen carousel items clipped inside an intentional horizontal scroll strip
        let ancestor = img.parentElement;
        while (ancestor && ancestor !== document.body) {
          const style = window.getComputedStyle(ancestor);
          if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
            return rect.width > window.innerWidth + 1;
          }
          ancestor = ancestor.parentElement;
        }
        return rect.right > window.innerWidth + 1;
      })
      .map((img) => ({
        alt: img.alt,
        right: Math.round(img.getBoundingClientRect().right),
        viewport: window.innerWidth,
      }));

    return {
      innerWidth: window.innerWidth,
      docScrollWidth: doc.scrollWidth,
      bodyScrollWidth: body ? body.scrollWidth : 0,
      overflowingImages,
    };
  });

  expect(
    metrics.docScrollWidth,
    `Horizontal overflow on ${label} at ${viewportWidth}px: scrollWidth=${metrics.docScrollWidth} > innerWidth=${metrics.innerWidth}`
  ).toBeLessThanOrEqual(metrics.innerWidth);

  expect(
    metrics.overflowingImages,
    `Images overflow viewport on ${label} at ${viewportWidth}px: ${JSON.stringify(metrics.overflowingImages)}`
  ).toEqual([]);
}

test.describe('Responsive viewport layout & zero horizontal scroll (320, 375, 768, 1024, 1440px)', () => {
  test.beforeAll(() => {
    ensureScreenshotDir();
  });

  for (const vp of VIEWPORTS) {
    test(`verifies home, menu, cart, checkout, and orders at ${vp.width}px`, async ({ page }) => {
      await page.setViewportSize(vp);
      await seedMockSession(page);

      // 1. Home
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await assertNoHorizontalOverflow(page, 'home', vp.width);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `home-${vp.width}px.png`),
        fullPage: false,
      });

      // 2. Menu (wait for dishes to finish loading)
      await page.goto('/products/rest-dakshin-spice/Dakshin%20Spice%20Tiffins');
      await expect(page.getByRole('heading', { name: /dakshin spice tiffins/i })).toBeVisible();
      await expect(page.getByRole('button', { name: /^add$/i }).first()).toBeVisible();
      await assertNoHorizontalOverflow(page, 'menu', vp.width);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `menu-${vp.width}px.png`),
        fullPage: false,
      });

      // 3. Cart Drawer
      await page.getByRole('button', { name: /open cart,/i }).click();
      await expect(page.getByRole('dialog', { name: /shopping cart/i })).toBeVisible();
      await assertNoHorizontalOverflow(page, 'cart', vp.width);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `cart-${vp.width}px.png`),
        fullPage: false,
      });
      await page.getByRole('button', { name: /close cart/i }).click();

      // 4. Checkout
      await page.goto('/checkout');
      await expect(page.getByRole('heading', { name: /^checkout$/i })).toBeVisible();
      await assertNoHorizontalOverflow(page, 'checkout', vp.width);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `checkout-${vp.width}px.png`),
        fullPage: false,
      });

      // 5. Orders
      await page.goto('/orders');
      await expect(page.getByRole('heading', { name: /your orders/i })).toBeVisible();
      await expect(page.getByText(/dakshin spice tiffins/i).first()).toBeVisible();
      await assertNoHorizontalOverflow(page, 'orders', vp.width);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `orders-${vp.width}px.png`),
        fullPage: false,
      });
    });
  }
});
