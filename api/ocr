// Vercel Serverless Function: /api/ocr
// Використовує Gemini Vision для розпізнавання українських накладних і чеків.
// Додай змінну оточення GEMINI_API_KEY у Vercel -> Settings -> Environment Variables.

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'GEMINI_API_KEY not configured' });
  }

  try {
    const { imageBase64, mimeType = 'image/jpeg' } = req.body || {};
    if (!imageBase64) {
      return res.status(400).json({ error: 'imageBase64 is required' });
    }

    const prompt = [
      'Ти OCR-асистент для HoReCa в Україні. Розпізнай фото накладної або чека.',
      'Поверни ТІЛЬКИ валідний JSON без markdown-обгортки у форматі:',
      '{ "supplier": "назва постачальника або порожньо", "num": "номер накладної або порожньо", "printedTotal": число_з_паперу, "lines": [ { "name": "назва товару", "qty": число, "unit": "кг/л/шт", "price": ціна_за_одиницю } ] }'
    ].join(' ');

    const apiResp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: imageBase64 } }
            ]
          }],
          generationConfig: {
            response_mime_type: 'application/json',
            temperature: 0.1
          }
        })
      }
    );

    if (!apiResp.ok) {
      const errText = await apiResp.text();
      return res.status(502).json({ error: 'Gemini API error', details: errText.slice(0, 300) });
    }

    const payload = await apiResp.json();
    const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);
    return res.status(200).json(parsed);
  } catch (err) {
    return res.status(500).json({ error: 'OCR parsing failed', message: err.message });
  }
}
