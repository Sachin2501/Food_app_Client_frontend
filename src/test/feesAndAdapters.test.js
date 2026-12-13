import { describe, it, expect } from 'vitest';
import { calculateCartTotals, FEES_CONFIG } from '../config/fees';
import {
  normalizeVendors,
  normalizeProducts,
  extractErrorMessage,
} from '../api/adapters';
import {
  transformCloudinaryUrl,
  buildCloudinarySrcSet,
} from '../utils/cloudinary';

describe('Fee calculations (src/config/fees.js)', () => {
  it('returns zeroes for an empty cart', () => {
    const totals = calculateCartTotals(0);
    expect(totals.subtotal).toBe(0);
    expect(totals.deliveryFee).toBe(0);
    expect(totals.gstAmount).toBe(0);
    expect(totals.estimatedTotal).toBe(0);
  });

  it('charges ₹40 delivery and 5% GST below ₹299', () => {
    const totals = calculateCartTotals(200);
    expect(totals.deliveryFee).toBe(FEES_CONFIG.DELIVERY_FEE);
    expect(totals.isFreeDelivery).toBe(false);
    expect(totals.freeDeliveryRemaining).toBe(99);
    expect(totals.gstAmount).toBe(10);
    expect(totals.estimatedTotal).toBe(250);
  });

  it('unlocks free delivery at and above ₹299', () => {
    const totals = calculateCartTotals(300);
    expect(totals.deliveryFee).toBe(0);
    expect(totals.isFreeDelivery).toBe(true);
    expect(totals.freeDeliveryRemaining).toBe(0);
    expect(totals.gstAmount).toBe(15);
    expect(totals.estimatedTotal).toBe(315);
  });
});

describe('API response adapters (src/api/adapters.js)', () => {
  it('normalizes both unified vendors[] and legacy vendors[].firm[] shapes', () => {
    const unified = normalizeVendors({
      success: true,
      data: {
        vendors: [
          {
            _id: 'v1',
            firmName: 'Dakshin Spice',
            image: 'dosa.jpg',
            offer: '20% OFF',
            region: ['South-Indian'],
            area: 'Boring Road',
          },
        ],
      },
    });
    expect(unified).toHaveLength(1);
    expect(unified[0].firmName).toBe('Dakshin Spice');

    const legacy = normalizeVendors({
      vendors: [
        {
          _id: 'owner1',
          firm: [
            {
              _id: 'f1',
              firmName: 'Legacy Kitchen',
              region: ['North-Indian'],
              area: 'Patna',
            },
          ],
        },
      ],
    });
    expect(legacy).toHaveLength(1);
    expect(legacy[0]._id).toBe('f1');
    expect(legacy[0].firmName).toBe('Legacy Kitchen');
  });

  it('never crashes on malformed vendor or product payloads', () => {
    expect(normalizeVendors(null)).toEqual([]);
    expect(normalizeVendors({})).toEqual([]);
    expect(normalizeProducts(undefined)).toEqual([]);
    expect(normalizeProducts({ data: { products: null } })).toEqual([]);
  });

  it('preserves isAvailable=false and long dish names in normalizeProducts', () => {
    const longName =
      'Royal Hyderabadi Special Double Ghee Roast Masala Dosa with Extra Crispy Gunpowder Podi and Triple Chutney Platter';
    const items = normalizeProducts({
      success: true,
      data: {
        products: [
          { _id: 'p1', productName: longName, price: 240, isAvailable: false },
          { _id: 'p2', productName: 'Idli', price: 80 },
        ],
      },
    });
    expect(items[0].productName).toBe(longName);
    expect(items[0].isAvailable).toBe(false);
    expect(items[1].isAvailable).toBe(true);
  });

  it('extracts friendly error messages for server errors, timeouts, and backend down', () => {
    expect(
      extractErrorMessage({ response: { data: { message: 'Invalid credentials' } } })
    ).toBe('Invalid credentials');
    expect(extractErrorMessage({ code: 'ECONNABORTED' })).toMatch(/taking longer/i);
    expect(extractErrorMessage({ message: 'Network Error' })).toMatch(/unable to reach/i);
  });
});

describe('Cloudinary URL transformations (src/utils/cloudinary.js)', () => {
  const sampleUrl = 'https://res.cloudinary.com/demo/image/upload/v1700000000/foods/dosa.jpg';

  it('inserts f_auto,q_auto,w_400 for cards and w_800 for detail views', () => {
    expect(transformCloudinaryUrl(sampleUrl, 400)).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_400/v1700000000/foods/dosa.jpg'
    );
    expect(transformCloudinaryUrl(sampleUrl, 800)).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/v1700000000/foods/dosa.jpg'
    );
  });

  it('builds responsive srcset for Cloudinary URLs and leaves non-Cloudinary URLs untouched', () => {
    const cardSrcSet = buildCloudinarySrcSet(sampleUrl, 'card');
    expect(cardSrcSet).toContain('f_auto,q_auto,w_200/v1700000000/foods/dosa.jpg 200w');
    expect(cardSrcSet).toContain('f_auto,q_auto,w_400/v1700000000/foods/dosa.jpg 400w');
    expect(cardSrcSet).toContain('f_auto,q_auto,w_600/v1700000000/foods/dosa.jpg 600w');

    const detailSrcSet = buildCloudinarySrcSet(sampleUrl, 'detail');
    expect(detailSrcSet).toContain('f_auto,q_auto,w_800/v1700000000/foods/dosa.jpg 800w');

    expect(transformCloudinaryUrl('/assets/item/Dosa.webp', 400)).toBe('/assets/item/Dosa.webp');
    expect(transformCloudinaryUrl('https://cdn.example.com/photo.jpg', 400)).toBe(
      'https://cdn.example.com/photo.jpg'
    );
    expect(buildCloudinarySrcSet('/assets/item/Dosa.webp', 'card')).toBeUndefined();
    expect(buildCloudinarySrcSet('https://cdn.example.com/photo.jpg', 'detail')).toBeUndefined();
  });
});
