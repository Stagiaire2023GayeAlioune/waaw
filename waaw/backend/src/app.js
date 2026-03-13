const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
// Charger .env depuis le dossier backend (même en prod : un seul fichier .env).
// Chemin relatif au dossier backend pour que le déploiement fonctionne quel que soit le répertoire de démarrage.
const envPath = path.join(__dirname, '..', '.env');
require('dotenv').config({ path: envPath, quiet: true });


const app = express();

// Nécessaire pour que les redirections OAuth/Telegram utilisent la bonne URL (tunnel) quand la requête passe par le proxy
app.set('trust proxy', 1);

app.use(cors({
    origin: function (origin, callback) {
        // Autoriser les requêtes sans origin (comme Postman, curl, etc.)
        if (!origin) {
            return callback(null, true);
        }
        
        const { getFrontendUrl, getApiUrl } = require('./config/urls');
        const frontendUrl = getFrontendUrl();
        const allowedOrigins = [
            frontendUrl,
            'http://localhost:3001',
            'http://localhost:3002', // Port alternatif si 3001 est occupé
            'http://127.0.0.1:3001',
            'http://127.0.0.1:3002',
            'https://localhost:3001',
            'https://localhost:3002',
            // Variantes pour compatibilité
            frontendUrl.replace('localhost', '127.0.0.1'),
            frontendUrl.replace('127.0.0.1', 'localhost'),
            // Support HTTPS (ngrok, Cloudflare Tunnel, production)
            frontendUrl.replace('http://', 'https://'),
            frontendUrl.replace('https://', 'http://'),
            // Production : domaine réel (origine = domaine sans chemin)
            ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',').map(s => s.trim()).filter(Boolean) : []),
            'https://waaw.cloud',
            'https://www.waaw.cloud',
            'http://waaw.cloud',
            'http://www.waaw.cloud'
        ];
        
        // En développement, accepter toutes les origines locales, ngrok et Cloudflare Tunnel
        if (process.env.NODE_ENV === 'development') {
            // Accepter localhost, 127.0.0.1, IPs locales, ngrok et Cloudflare Tunnel
            // Pattern pour IPs locales : 192.168.x.x, 10.x.x.x, 172.16-31.x.x
            if (origin && (
                origin.includes('localhost') || 
                origin.includes('127.0.0.1') ||
                origin.includes('ngrok') ||
                origin.includes('trycloudflare') ||
                origin.includes('cloudflare') ||
                origin.match(/^https?:\/\/192\.168\.\d+\.\d+/) ||
                origin.match(/^https?:\/\/10\.\d+\.\d+\.\d+/) ||
                origin.match(/^https?:\/\/172\.(1[6-9]|2[0-9]|3[01])\.\d+\.\d+/)
            )) {
                console.log(`✅ CORS: Origin autorisée (développement): ${origin}`);
                return callback(null, true);
            }
        }
        
        if (allowedOrigins.indexOf(origin) !== -1) {
            if (process.env.NODE_ENV === 'development') {
                console.log(`✅ CORS: Origin autorisée: ${origin}`);
            }
            callback(null, true);
        } else {
            console.log(`❌ CORS blocked origin: ${origin}`);
            console.log(`   Allowed origins:`, allowedOrigins);
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-User-Id', 'X-Act-Id', 'ngrok-skip-browser-warning'],
    exposedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Session WAAW : X-User-Id et X-Act-Id (utilisateur connecté depuis waaw) → req.waawUserId, req.waawAct
const { waawSession } = require('./middleware/waawSession');
app.use(waawSession);

// Middleware de logging pour les requêtes Telegram (debug)
app.use((req, res, next) => {
    if (req.url.includes('telegram') || req.url.includes('callback')) {
        console.log(`\n🌐 [APP] ${req.method} ${req.url}`);
        console.log(`🌐 [APP] Query:`, req.query);
        console.log(`🌐 [APP] Headers Host:`, req.get('host'));
        console.log(`🌐 [APP] Headers Referer:`, req.get('referer'));
    }
    next();
});

// Routes Auth (entrée WAAW, session)
const authRoutes = require('./routes/auth');
app.use('/api/auth', authRoutes);

// Routes OAuth (inclut whatsapp-web en sous-route /whatsapp-web)
const oauthRoutes = require('./routes/oauth');
app.use('/api/oauth', oauthRoutes);
app.use('/oauth', oauthRoutes);

// Routes Constraints
const constraintsRoutes = require('./routes/constraints');
app.use('/api/constraints', constraintsRoutes);

// Routes Publications
const publicationsRoutes = require('./routes/publications');
app.use('/api/publications', publicationsRoutes);

// Routes WhatsApp (templates, webhook)
const whatsappRoutes = require('./routes/whatsapp');
app.use('/api/whatsapp', whatsappRoutes);

// Webhook TikTok (URL de rappel — à enregistrer dans TikTok for Developers)
const tiktokWebhookRoutes = require('./routes/tiktokWebhook');
app.use('/api/webhooks/tiktok', tiktokWebhookRoutes);

// Webhook Telegram (my_chat_member pour enregistrer les canaux automatiquement)
const telegramWebhookRoutes = require('./routes/telegramWebhook');
app.use('/api/telegram', telegramWebhookRoutes);

// Routes Media
const mediaRoutes = require('./routes/media');
app.use('/api/media', mediaRoutes);

// Routes Admin
const adminRoutes = require('./routes/admin');
app.use('/api/admin', adminRoutes);

// Health : accepter /api/health ET /health (le proxy peut transmettre le chemin sans préfixe /api)
const healthHandler = (req, res) => {
    if (process.env.NODE_ENV !== 'production') {
        console.log('[API] GET /api/health OK');
    }
    const { getApiUrl } = require('./config/urls');
    res.json({
        status: 'OK',
        message: 'API is running',
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV,
        apiUrl: getApiUrl()
    });
};
app.get('/api/health', healthHandler);
app.get('/health', healthHandler);

app.get('/api/test/db', async (req, res) => {
    try {
        const { query } = require('./config/database');
        const result = await query('SELECT COUNT(*) as count FROM social_networks');
        res.json({ 
            success: true, 
            message: 'Database connected',
            networksCount: result.recordset[0].count
        });
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            error: error.message 
        });
    }
});

app.get('/api/test/redis', async (req, res) => {
    try {
        const { connect } = require('./config/redis');
        const redisClient = await connect();
        
        await redisClient.set('test_key', 'test_value');
        const value = await redisClient.get('test_key');
        await redisClient.del('test_key');
        
        res.json({ 
            success: true, 
            message: 'Redis connected',
            testValue: value
        });
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            error: error.message 
        });
    }
});

// Route Data Deletion (conformité Meta/Facebook - doit être à la racine)
const dataDeletionRoutes = require('./routes/dataDeletion');
app.use('/', dataDeletionRoutes);

// Pages légales (Conditions d'utilisation, Politique de confidentialité) — accessibles en HTTPS pour validation TikTok/Meta
const legalDir = path.join(__dirname, '..', 'legal');
app.get('/terms', (req, res) => res.sendFile(path.join(legalDir, 'terms.html')));
app.get('/terms.html', (req, res) => res.sendFile(path.join(legalDir, 'terms.html')));
app.get('/privacy', (req, res) => res.sendFile(path.join(legalDir, 'privacy.html')));
app.get('/privacy.html', (req, res) => res.sendFile(path.join(legalDir, 'privacy.html')));

// Fichier de vérification TikTok (préfixe d'URL) — servir depuis backend/public/ ou frontend/public/
app.get(/^\/tiktok[a-zA-Z0-9_-]+\.txt$/i, (req, res) => {
    const filename = req.path.slice(1);
    const backendPublic = path.join(__dirname, '..', 'public');
    const frontendPublic = path.join(__dirname, '..', '..', 'frontend', 'public');
    const backendFile = path.join(backendPublic, filename);
    const frontendFile = path.join(frontendPublic, filename);
    const filePath = fs.existsSync(backendFile) ? backendFile : (fs.existsSync(frontendFile) ? frontendFile : null);
    if (!filePath) {
        return res.status(404).type('text/plain').send('Fichier de vérification TikTok introuvable. Placez ' + filename + ' dans backend/public/ ou frontend/public/.');
    }
    res.type('text/plain').sendFile(filePath);
});

app.use((err, req, res, next) => {
    console.error('Error:', err);
    res.status(500).json({ 
        error: 'Server error', 
        message: err.message 
    });
});

app.use((req, res) => {
    if (process.env.NODE_ENV !== 'production') {
        console.log('[API] 404 →', req.method, req.path);
    }
    res.status(404).json({ error: 'Route not found' });
});

// Démarrer le service de refresh automatique des tokens
const tokenRefreshService = require('./services/tokenRefreshService');

// Initialiser la queue de publications
const publicationQueue = require('./services/publicationQueue');

// Migrations automatiques (colonnes manquantes ajoutées si nécessaire)
const { runMigrations } = require('./utils/dbMigrations');

const { getApiUrl, getFrontendUrl } = require('./config/urls');
const PORT = parseInt(process.env.PORT, 10) || 3001;
const API_URL = getApiUrl();
const FRONTEND_URL = getFrontendUrl();

// Avertissement si production mais config typique dev (proxy IIS attend 3001)
if (process.env.NODE_ENV === 'production') {
    if (PORT !== 3001) {
        console.warn(`[PROD] Attention: PORT=${PORT} ; le proxy IIS (Web.config) cible 3001. Pensez à PORT=3001 dans .env.`);
    }
    const u = (process.env.API_URL || '').toLowerCase();
    if (u && (u.includes('localhost') || u.includes('127.0.0.1') || u.includes('trycloudflare') || u.includes('ngrok'))) {
        console.warn('[PROD] Attention: API_URL ressemble à un environnement de dev. Pour la prod, utilisez API_URL=https://www.waaw.cloud dans .env.');
    }
}

async function startServer() {
    try {
        await runMigrations();
    } catch (err) {
        console.error('[Startup] Migrations DB échouées:', err.message);
        process.exit(1);
    }

    app.listen(PORT, '0.0.0.0', () => {
        console.log(`Server started on ${API_URL}`);
        console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
        console.log(`API: ${API_URL}/api`);
        console.log(`Frontend URL: ${FRONTEND_URL}`);
        console.log(`Listening on port ${PORT} (0.0.0.0 - accessible depuis ngrok/Cloudflare Tunnel)`);
        
        // Démarrer le service de refresh automatique (toutes les heures)
        if (process.env.NODE_ENV !== 'test') {
            tokenRefreshService.start(60 * 60 * 1000); // 1 heure
            
            // Initialiser la queue de publications
            publicationQueue.initialize().catch(err => {
                console.error('Erreur lors de l\'initialisation de la queue:', err);
            });
        }
    });
}

startServer().catch(err => {
    console.error('[Startup] Erreur:', err);
    process.exit(1);
});

