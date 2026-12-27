const emailjs = require('@emailjs/nodejs');
const { handleOptions, requireMethod, parseJsonBody, sanitizeText } = require('./_lib/http');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'POST')) return;

  // Never fall back to REACT_APP_* variables for server secrets
  const serviceId = process.env.EMAILJS_SERVICE_ID;
  const templateId = process.env.EMAILJS_TEMPLATE_ID;
  const publicKey = process.env.EMAILJS_PUBLIC_KEY;
  const privateKey = process.env.EMAILJS_PRIVATE_KEY;

  if (!serviceId || !templateId || !publicKey || !privateKey) {
    return res.status(500).json({
      error: 'Email service not configured',
    });
  }

  try {
    const body = await parseJsonBody(req);
    const from_name = sanitizeText(body.from_name, 100);
    const user_email = sanitizeText(body.user_email, 254).toLowerCase();
    const message = sanitizeText(body.message, 2000);
    const subject = sanitizeText(body.subject, 150);

    if (!from_name || !user_email || !message) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    if (!EMAIL_RE.test(user_email)) {
      return res.status(400).json({ error: 'Invalid email address' });
    }

    // Strict allowlist prevents EmailJS template parameter injection
    const templateParams = { from_name, user_email, message };
    if (subject) templateParams.subject = subject;

    await emailjs.send(serviceId, templateId, templateParams, {
      publicKey,
      privateKey,
    });

    return res.status(200).json({ message: 'Email sent successfully!' });
  } catch (error) {
    const status = error.statusCode || 500;
    console.error('Error sending email:', error.message);
    return res.status(status).json({ error: status === 400 ? error.message : 'Failed to send email.' });
  }
};
