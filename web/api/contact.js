const emailjs = require('@emailjs/nodejs');
const { handleOptions, requireMethod, parseJsonBody } = require('./_lib/http');

module.exports = async function handler(req, res) {
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, 'POST')) return;

  const serviceId = process.env.EMAILJS_SERVICE_ID || process.env.REACT_APP_EMAILJS_SERVICE_ID;
  const templateId = process.env.EMAILJS_TEMPLATE_ID || process.env.REACT_APP_EMAILJS_TEMPLATE_ID;
  const publicKey = process.env.EMAILJS_PUBLIC_KEY || process.env.REACT_APP_EMAILJS_PUBLIC_KEY;
  const privateKey = process.env.EMAILJS_PRIVATE_KEY || process.env.REACT_APP_EMAILJS_PRIVATE_KEY;

  if (!serviceId || !templateId || !publicKey || !privateKey) {
    return res.status(500).json({
      error: 'Email service not configured',
      message: 'Set EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, EMAILJS_PUBLIC_KEY, and EMAILJS_PRIVATE_KEY in Vercel Environment Variables.',
    });
  }

  try {
    const data = await parseJsonBody(req);
    if (!data.from_name || !data.user_email || !data.message) {
      return res.status(400).json({ error: 'Bad Request: Missing required fields.' });
    }

    await emailjs.send(serviceId, templateId, data, {
      publicKey,
      privateKey,
    });

    return res.status(200).json({ message: 'Email sent successfully!' });
  } catch (error) {
    console.error('Error sending email:', error);
    return res.status(500).json({ message: 'Failed to send email.' });
  }
};
