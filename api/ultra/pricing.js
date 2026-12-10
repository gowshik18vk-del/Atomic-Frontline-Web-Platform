import { computeUltraPricing } from '../payments/rates.js';

export default async function handler(_req, res) {
  const pricing = await computeUltraPricing();
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).json(pricing);
}
