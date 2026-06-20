/**
 * Unit tests for Zod validation schemas.
 * Tests all schemas exported from backend/validation.js.
 */
const {
  signupSchema,
  loginSchema,
  registerSchema,
  paymentSubmitSchema,
  contactSchema,
  updateProfileSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  adminEditRegistrationSchema,
  userEditRegistrationSchema,
  ALLOWED_SPORTS
} = require('../../backend/validation');

// ─────────────────────────────────────────────
//  signupSchema
// ─────────────────────────────────────────────
describe('signupSchema', () => {
  const validPayload = {
    name: 'John Doe',
    email: 'john@example.com',
    phone: '+91 9876543210',
    password: 'secret123'
  };

  test('valid payload passes', () => {
    const result = signupSchema.safeParse(validPayload);
    expect(result.success).toBe(true);
  });

  test('missing name fails', () => {
    const result = signupSchema.safeParse({ ...validPayload, name: '' });
    expect(result.success).toBe(false);
    expect(result.error.errors.some(e => e.message.includes('name'))).toBe(true);
  });

  test('invalid email fails', () => {
    const result = signupSchema.safeParse({ ...validPayload, email: 'not-an-email' });
    expect(result.success).toBe(false);
    expect(result.error.errors.some(e => e.message.includes('email'))).toBe(true);
  });

  test('short password fails', () => {
    const result = signupSchema.safeParse({ ...validPayload, password: '12345' });
    expect(result.success).toBe(false);
    expect(result.error.errors.some(e => e.message.includes('6 characters'))).toBe(true);
  });

  test('invalid phone fails', () => {
    const result = signupSchema.safeParse({ ...validPayload, phone: 'abc' });
    expect(result.success).toBe(false);
  });

  test('trims whitespace from name and email', () => {
    const result = signupSchema.safeParse({ ...validPayload, name: '  John  ', email: '  john@example.com  ' });
    expect(result.success).toBe(true);
    expect(result.data.name).toBe('John');
    expect(result.data.email).toBe('john@example.com');
  });
});

// ─────────────────────────────────────────────
//  loginSchema
// ─────────────────────────────────────────────
describe('loginSchema', () => {
  test('valid payload passes', () => {
    const result = loginSchema.safeParse({ email: 'user@test.com', password: 'pass123' });
    expect(result.success).toBe(true);
  });

  test('empty email fails', () => {
    const result = loginSchema.safeParse({ email: '', password: 'pass123' });
    expect(result.success).toBe(false);
  });

  test('empty password fails', () => {
    const result = loginSchema.safeParse({ email: 'user@test.com', password: '' });
    expect(result.success).toBe(false);
  });
});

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
//  forgotPasswordSchema
// ─────────────────────────────────────────────
describe('forgotPasswordSchema', () => {
  test('valid email passes', () => {
    const result = forgotPasswordSchema.safeParse({ email: 'user@test.com' });
    expect(result.success).toBe(true);
  });

  test('invalid email fails', () => {
    const result = forgotPasswordSchema.safeParse({ email: 'bad' });
    expect(result.success).toBe(false);
  });
});

// ─────────────────────────────────────────────
//  resetPasswordSchema
// ─────────────────────────────────────────────
describe('resetPasswordSchema', () => {
  test('valid payload passes', () => {
    const result = resetPasswordSchema.safeParse({
      email: 'user@test.com',
      otp: '123456',
      password: 'newpass123'
    });
    expect(result.success).toBe(true);
  });

  test('OTP shorter than 6 chars fails', () => {
    const result = resetPasswordSchema.safeParse({
      email: 'user@test.com',
      otp: '12345',
      password: 'newpass123'
    });
    expect(result.success).toBe(false);
  });

  test('OTP longer than 6 chars fails', () => {
    const result = resetPasswordSchema.safeParse({
      email: 'user@test.com',
      otp: '1234567',
      password: 'newpass123'
    });
    expect(result.success).toBe(false);
  });

  test('short password fails', () => {
    const result = resetPasswordSchema.safeParse({
      email: 'user@test.com',
      otp: '123456',
      password: '12345'
    });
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
