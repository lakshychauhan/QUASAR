const { z } = require('zod');
const fs = require('fs');

const ALLOWED_SPORTS = [
  'Cricket', 'Football', 'Volleyball', 'Basketball',
  'Kabaddi', 'Badminton', 'Athletics', 'Table Tennis'
];

// Validation middleware
const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) {
    // Clean up uploaded file if validation fails to prevent orphaned uploads
    if (req.file && req.file.path && fs.existsSync(req.file.path)) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    // Collect error messages and deduplicate them
    const errors = [...new Set(result.error.errors.map(err => err.message))];
    return res.status(400).json({ success: false, errors });
  }
  // Replace req.body with the sanitized/parsed data from Zod
  req.body = result.data;
  next();
};

const signupSchema = z.object({
  name: z.string({ required_error: 'Full name is required' })
    .trim()
    .min(1, 'Full name is required'),
  email: z.string({ required_error: 'Valid email is required' })
    .trim()
    .email('Valid email is required'),
  phone: z.string({ required_error: 'Valid phone number is required' })
    .trim()
    .regex(/^[+\d\s-]{7,15}$/, 'Valid phone number is required'),
  password: z.string({ required_error: 'Password must be at least 6 characters' })
    .min(6, 'Password must be at least 6 characters')
});

const loginSchema = z.object({
  email: z.string({ required_error: 'Email and password are required' })
    .trim()
    .min(1, 'Email and password are required'),
  password: z.string({ required_error: 'Email and password are required' })
    .min(1, 'Email and password are required')
});

const registerSchema = z.object({
  name: z.string({ required_error: 'Full name is required' })
    .trim()
    .min(1, 'Full name is required'),
  collegeId: z.string({ required_error: 'College ID is required' })
    .trim()
    .min(1, 'College ID is required'),
  college: z.string({ required_error: 'College name is required' })
    .trim()
    .min(1, 'College name is required'),
  year: z.union([z.number(), z.string()], { required_error: 'Year of study is required' })
    .transform(val => String(val).trim())
    .refine(val => val.length > 0, 'Year of study is required'),
  email: z.string({ required_error: 'Valid email is required' })
    .trim()
    .email('Valid email is required'),
  phone: z.string({ required_error: 'Valid phone number is required' })
    .trim()
    .regex(/^[+\d\s-]{7,15}$/, 'Valid phone number is required'),
  sports: z.array(z.string(), { required_error: 'Select at least one sport' })
    .min(1, 'Select at least one sport')
    .refine(
      (sports) => sports.every(sport => ALLOWED_SPORTS.includes(sport)),
      (sports) => {
        const invalid = sports.filter(s => !ALLOWED_SPORTS.includes(s));
        return { message: `Invalid sport(s): ${invalid.join(', ')}` };
      }
    ),
  accommodation: z.string().optional().default('no')
});

const paymentSubmitSchema = z.object({
  refId: z.string({ required_error: 'Registration Reference ID is required' })
    .trim()
    .min(1, 'Registration Reference ID is required'),
  utr: z.string({ required_error: 'UTR/Transaction ID is required' })
    .trim()
    .min(1, 'UTR/Transaction ID is required'),
  amount: z.union([z.number(), z.string()], { required_error: 'Valid payment amount is required' })
    .transform(val => Number(val))
    .refine(val => !isNaN(val) && val > 0, 'Valid payment amount is required'),
  mode: z.string({ required_error: 'Payment mode is required' })
    .min(1, 'Payment mode is required'),
  paymentDate: z.string({ required_error: 'Payment date is required' })
    .min(1, 'Payment date is required')
});

const contactSchema = z.object({
  name: z.string({ required_error: 'Name is required' })
    .trim()
    .min(1, 'Name is required'),
  email: z.string({ required_error: 'Valid email is required' })
    .trim()
    .email('Valid email is required'),
  queryType: z.string().optional().default('General Enquiry'),
  message: z.string({ required_error: 'Message is required' })
    .trim()
    .min(1, 'Message is required')
});

const updateProfileSchema = z.object({
  name: z.string({ required_error: 'Full name is required' })
    .trim()
    .min(1, 'Full name is required'),
  phone: z.string({ required_error: 'Valid phone number is required' })
    .trim()
    .regex(/^[+\d\s-]{7,15}$/, 'Valid phone number is required')
});

const adminEditRegistrationSchema = z.object({
  name: z.string().trim().min(1, 'Full name is required').optional(),
  collegeId: z.string().trim().min(1, 'College ID is required').optional(),
  college: z.string().trim().min(1, 'College name is required').optional(),
  year: z.union([z.number(), z.string()]).transform(val => String(val).trim()).refine(val => val.length > 0, 'Year of study is required').optional(),
  email: z.string().trim().email('Valid email is required').optional(),
  phone: z.string().trim().regex(/^[+\d\s-]{7,15}$/, 'Valid phone number is required').optional(),
  sports: z.array(z.string()).min(1, 'Select at least one sport')
    .refine(
      (sports) => sports.every(sport => ALLOWED_SPORTS.includes(sport)),
      (sports) => {
        const invalid = sports.filter(s => !ALLOWED_SPORTS.includes(s));
        return { message: `Invalid sport(s): ${invalid.join(', ')}` };
      }
    ).optional(),
  accommodation: z.string().optional()
});

const userEditRegistrationSchema = z.object({
  sports: z.array(z.string(), { required_error: 'Select at least one sport' })
    .min(1, 'Select at least one sport')
    .refine(
      (sports) => sports.every(sport => ALLOWED_SPORTS.includes(sport)),
      (sports) => {
        const invalid = sports.filter(s => !ALLOWED_SPORTS.includes(s));
        return { message: `Invalid sport(s): ${invalid.join(', ')}` };
      }
    )
});

const forgotPasswordSchema = z.object({
  email: z.string({ required_error: 'Valid email is required' })
    .trim()
    .email('Valid email is required')
});

const resetPasswordSchema = z.object({
  email: z.string({ required_error: 'Valid email is required' })
    .trim()
    .email('Valid email is required'),
  otp: z.string({ required_error: 'OTP code is required' })
    .trim()
    .min(6, 'Invalid OTP code')
    .max(6, 'Invalid OTP code'),
  password: z.string({ required_error: 'Password must be at least 6 characters' })
    .min(6, 'Password must be at least 6 characters')
});

module.exports = {
  validate,
  ALLOWED_SPORTS,
  signupSchema,
  loginSchema,
  registerSchema,
  paymentSubmitSchema,
  contactSchema,
  updateProfileSchema,
  adminEditRegistrationSchema,
  userEditRegistrationSchema,
  forgotPasswordSchema,
  resetPasswordSchema
};
