/**
 * Unit tests for Zod validation schemas.
 * Tests all schemas exported from backend/validation.js.
 */
const {
  registerSchema,
  paymentSubmitSchema,
  contactSchema,
  updateProfileSchema,
  adminEditRegistrationSchema,
  userEditRegistrationSchema,
  ALLOWED_SPORTS
} = require('../../backend/validation');



// ─────────────────────────────────────────────
//  registerSchema
// ─────────────────────────────────────────────
describe('registerSchema', () => {
  const validPayload = {
    name: 'Player One',
    collegeId: 'COL-001',
    college: 'Test College',
    year: '2nd Year',
    email: 'player@college.edu',
    phone: '+91 9876543210',
    sports: ['Cricket', 'Football'],
    accommodation: 'yes'
  };

  test('valid payload passes', () => {
    const result = registerSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  test('numeric year is accepted and transformed to string', () => {
    const result = registerSchema.safeParse({ ...validPayload, year: 2 });
    expect(result.success).toBe(true);
    expect(result.data.year).toBe('2');
  });

  test('empty sports array fails', () => {
    const result = registerSchema.safeParse({ ...validPayload, sports: [] });
    expect(result.success).toBe(false);
    expect(result.error.errors.some(e => e.message.includes('at least one sport'))).toBe(true);
  });

  test('invalid sport name fails', () => {
    const result = registerSchema.safeParse({ ...validPayload, sports: ['Cricket', 'Quidditch'] });
    expect(result.success).toBe(false);
    expect(result.error.errors.some(e => e.message.includes('Quidditch'))).toBe(true);
  });

  test('all ALLOWED_SPORTS are accepted', () => {
    const result = registerSchema.safeParse({ ...validPayload, sports: [...ALLOWED_SPORTS] });
    expect(result.success).toBe(true);
    expect(result.data.sports).toEqual(ALLOWED_SPORTS);
  });

  test('accommodation defaults to "no" when missing', () => {
    const { accommodation, ...payload } = validPayload;
    const result = registerSchema.safeParse(payload);
    expect(result.success).toBe(true);
    expect(result.data.accommodation).toBe('no');
  });

  test('missing college ID fails', () => {
    const result = registerSchema.safeParse({ ...validPayload, collegeId: '' });
    expect(result.success).toBe(false);
  });

  test('phone with dashes and spaces passes', () => {
    const result = registerSchema.safeParse({ ...validPayload, phone: '+1 555-123-4567' });
    expect(result.success).toBe(true);
  });

  test('phone too short fails', () => {
    const result = registerSchema.safeParse({ ...validPayload, phone: '123' });
    expect(result.success).toBe(false);
  });
});

// ─────────────────────────────────────────────
//  paymentSubmitSchema
// ─────────────────────────────────────────────
describe('paymentSubmitSchema', () => {
  const validPayload = {
    refId: 'QSR-ABC123',
    utr: 'UTR123456789',
    amount: 2400,
    mode: 'UPI',
    paymentDate: '2026-10-01'
  };

  test('valid payload passes', () => {
    const result = paymentSubmitSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  test('string amount is transformed to number', () => {
    const result = paymentSubmitSchema.safeParse({ ...validPayload, amount: '2400' });
    expect(result.success).toBe(true);
    expect(result.data.amount).toBe(2400);
  });

  test('zero amount fails', () => {
    const result = paymentSubmitSchema.safeParse({ ...validPayload, amount: 0 });
    expect(result.success).toBe(false);
  });

  test('negative amount fails', () => {
    const result = paymentSubmitSchema.safeParse({ ...validPayload, amount: -100 });
    expect(result.success).toBe(false);
  });

  test('missing UTR fails', () => {
    const result = paymentSubmitSchema.safeParse({ ...validPayload, utr: '' });
    expect(result.success).toBe(false);
  });

  test('missing refId fails', () => {
    const result = paymentSubmitSchema.safeParse({ ...validPayload, refId: '' });
    expect(result.success).toBe(false);
  });
});

// ─────────────────────────────────────────────
//  contactSchema
// ─────────────────────────────────────────────
describe('contactSchema', () => {
  test('valid payload passes', () => {
    const result = contactSchema.safeParse({
      name: 'Jane Doe',
      email: 'jane@example.com',
      message: 'How do I register?'
    });
    expect(result.success).toBe(true);
  });

  test('queryType defaults to General Enquiry', () => {
    const result = contactSchema.safeParse({
      name: 'Jane Doe',
      email: 'jane@example.com',
      message: 'How do I register?'
    });
    expect(result.data.queryType).toBe('General Enquiry');
  });

  test('missing message fails', () => {
    const result = contactSchema.safeParse({
      name: 'Jane',
      email: 'jane@example.com',
      message: ''
    });
    expect(result.success).toBe(false);
  });

  test('invalid email fails', () => {
    const result = contactSchema.safeParse({
      name: 'Jane',
      email: 'notanemail',
      message: 'Hello'
    });
    expect(result.success).toBe(false);
  });
});

// ─────────────────────────────────────────────
//  updateProfileSchema
// ─────────────────────────────────────────────
describe('updateProfileSchema', () => {
  test('valid payload passes', () => {
    const result = updateProfileSchema.safeParse({ name: 'New Name', phone: '+91 1234567890' });
    expect(result.success).toBe(true);
  });

  test('invalid phone fails', () => {
    const result = updateProfileSchema.safeParse({ name: 'New Name', phone: 'abc' });
    expect(result.success).toBe(false);
  });
});



// ─────────────────────────────────────────────
//  userEditRegistrationSchema
// ─────────────────────────────────────────────
describe('userEditRegistrationSchema', () => {
  test('valid sports array passes', () => {
    const result = userEditRegistrationSchema.safeParse({ sports: ['Cricket', 'Football'] });
    expect(result.success).toBe(true);
  });

  test('empty sports array fails', () => {
    const result = userEditRegistrationSchema.safeParse({ sports: [] });
    expect(result.success).toBe(false);
  });

  test('invalid sport name rejected', () => {
    const result = userEditRegistrationSchema.safeParse({ sports: ['Tennis'] });
    expect(result.success).toBe(false);
  });
});

// ─────────────────────────────────────────────
//  adminEditRegistrationSchema
// ─────────────────────────────────────────────
describe('adminEditRegistrationSchema', () => {
  test('partial update with name only passes', () => {
    const result = adminEditRegistrationSchema.safeParse({ name: 'Updated Name' });
    expect(result.success).toBe(true);
  });

  test('empty object passes (all fields optional)', () => {
    const result = adminEditRegistrationSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  test('invalid email in partial update fails', () => {
    const result = adminEditRegistrationSchema.safeParse({ email: 'bad-email' });
    expect(result.success).toBe(false);
  });
});
