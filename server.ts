import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { google } from 'googleapis';
import cookieSession from 'cookie-session';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Middleware
app.use(express.json({ limit: '50mb' }));
app.use(cookieSession({
  name: 'session',
  keys: [process.env.SESSION_SECRET || 'youtube-automation-secret'],
  maxAge: 24 * 60 * 60 * 1000, // 24 hours
  secure: true,
  sameSite: 'none'
}));

const oauth2Client = new google.auth.OAuth2(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  `${process.env.APP_URL}/auth/callback`
);

const youtube = google.youtube('v3');

// Auth Routes
app.get('/api/auth/url', (req, res) => {
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: [
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/userinfo.profile'
    ],
    prompt: 'consent'
  });
  res.json({ url });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const { code } = req.query;
  try {
    const { tokens } = await oauth2Client.getToken(code as string);
    req.session!.tokens = tokens;
    
    // Send success message to parent and close popup
    res.send(`
      <html>
        <body>
          <script>
            if (window.opener) {
              window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS' }, '*');
              window.close();
            } else {
              window.location.href = '/';
            }
          </script>
          <p>Authentication successful. You can close this window.</p>
        </body>
      </html>
    `);
  } catch (error) {
    console.error('Error exchanging code for tokens:', error);
    res.status(500).send('Authentication failed');
  }
});

app.get('/api/auth/status', async (req, res) => {
  if (!req.session?.tokens) {
    return res.json({ authenticated: false });
  }
  
  try {
    oauth2Client.setCredentials(req.session.tokens);
    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const userInfo = await oauth2.userinfo.get();
    res.json({ authenticated: true, user: userInfo.data });
  } catch (error) {
    res.json({ authenticated: false });
  }
});

app.get('/api/auth/logout', (req, res) => {
  req.session = null;
  res.json({ success: true });
});

// YouTube Upload Endpoint
app.post('/api/youtube/upload', async (req, res) => {
  if (!req.session?.tokens) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  const { title, description, tags, videoData } = req.body;
  
  if (!videoData) {
    return res.status(400).json({ error: 'No video data provided' });
  }

  try {
    oauth2Client.setCredentials(req.session.tokens);
    
    // Decode base64 video data
    const buffer = Buffer.from(videoData.split(',')[1], 'base64');
    
    const response = await youtube.videos.insert({
      auth: oauth2Client,
      part: ['snippet', 'status'],
      requestBody: {
        snippet: {
          title,
          description,
          tags,
          categoryId: '22', // People & Blogs
        },
        status: {
          privacyStatus: 'unlisted', // Default to unlisted for safety
          selfDeclaredMadeForKids: false,
        },
      },
      media: {
        body: buffer,
        mimeType: 'video/mp4'
      },
    });

    res.json({ success: true, videoId: response.data.id });
  } catch (error: any) {
    console.error('YouTube Upload Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// Vite Middleware for SPA
const vite = await createViteServer({
  server: { middlewareMode: true },
  appType: 'spa',
});
app.use(vite.middlewares);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://0.0.0.0:${PORT}`);
});
