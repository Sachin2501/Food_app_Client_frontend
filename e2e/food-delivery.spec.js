import { test, expect } from '@playwright/test';

test.describe('CraveLocal Food Delivery E2E Flows', () => {
  test('signup, browse, add to cart, COD checkout, and live order tracking', async ({ page }) => {
    const uniqueEmail = `rahul.${Date.now()}@example.com`;

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Sign up with a strong non-common password
    await page.getByRole('link', { name: /sign up/i }).click();
    await page.getByLabel(/full name/i).fill('Rahul Sharma');
    await page.getByLabel(/email address/i).fill(uniqueEmail);
    await page.getByLabel(/^password$/i).fill('CravePass99');
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Browse & open first restaurant
    await page.getByRole('link', { name: /browse restaurants/i }).click();
    await expect(page.getByText('Dakshin Spice Tiffins').first()).toBeVisible();
    await page.getByText('Dakshin Spice Tiffins').first().click();

    // Verify unavailable item is disabled
    await expect(page.getByRole('button', { name: /unavailable/i })).toBeDisabled();

    // Add an available dish and open cart drawer
    await page.getByRole('button', { name: /^add$/i }).first().click();
    await page.getByRole('button', { name: /open cart,/i }).click();
    await expect(page.getByRole('dialog', { name: /shopping cart/i })).toBeVisible();

    // Proceed to COD checkout
    await page.getByRole('button', { name: /proceed to checkout/i }).click();
    await expect(page).toHaveURL(/\/checkout/);

    await page.getByLabel(/mobile number/i).fill('9876543210');
    await page.getByLabel(/street address/i).fill('Flat 302, Sunrise Residency, Boring Road');
    await page.getByLabel(/city/i).fill('Patna');
    await page.getByLabel(/pincode/i).fill('800001');
    await page.getByLabel(/cash on delivery/i).check();
    await page.getByRole('button', { name: /place cod order/i }).click();

    // Order success & tracking bar
    await expect(page).toHaveURL(/\/order-success\//);
    await expect(page.getByRole('heading', { name: /yay! your order is on its way/i })).toBeVisible();
    await expect(page.getByText(/preparing/i).first()).toBeVisible();
  });

  test('register, login, checkout, and order history flow', async ({ page }) => {
    const email = `demo.buyer.${Date.now()}@example.com`;

    // Register first (no silent auto-register)
    await page.goto('/register');
    await page.getByLabel(/full name/i).fill('Demo Buyer');
    await page.getByLabel(/email address/i).fill(email);
    await page.getByLabel(/^password$/i).fill('CraveSecret99');
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Sign out and sign back in explicitly
    await page.getByRole('button', { name: /sign out/i }).first().click();
    await page.goto('/login');
    await page.getByLabel(/email address/i).fill(email);
    await page.getByLabel(/^password$/i).fill('CraveSecret99');
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // Open restaurant and add item
    await page.goto('/products/rest-dakshin-spice/Dakshin%20Spice%20Tiffins');
    await page.getByRole('button', { name: /^add$/i }).first().click();
    await page.goto('/checkout');

    await page.getByLabel(/mobile number/i).fill('9876543210');
    await page.getByLabel(/street address/i).fill('House 18, Kankarbagh Main Road');
    await page.getByLabel(/city/i).fill('Patna');
    await page.getByLabel(/pincode/i).fill('800020');

    const onlinePayBtn = page.getByRole('button', { name: /pay .* online/i });
    if (await onlinePayBtn.isVisible()) {
      await onlinePayBtn.click();
      await page.getByRole('button', { name: /cancel \/ close popup/i }).click();
      await expect(page.getByText(/payment didn't go through/i)).toBeVisible();
      await page.getByRole('button', { name: /retry payment/i }).click();
      await page.getByRole('button', { name: /simulate success/i }).click();
      await expect(page).toHaveURL(/\/order-success\//);
      await expect(page.getByText(/^paid$/i)).toBeVisible();
    } else {
      await page.getByRole('button', { name: /place cod order/i }).click();
      await expect(page).toHaveURL(/\/order-success\//);
    }

    // Check Order History
    await page.getByRole('link', { name: /all orders/i }).click();
    await expect(page).toHaveURL(/\/orders/);
    await expect(page.getByText('Dakshin Spice Tiffins').first()).toBeVisible();
  });
});
