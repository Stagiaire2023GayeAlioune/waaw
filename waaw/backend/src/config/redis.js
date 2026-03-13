const redis = require('redis');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });

const client = redis.createClient({
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined
});

client.on('error', (err) => {
    console.error('Redis Client Error', err);
});

client.on('connect', () => {
    console.log('Redis connected');
});

async function connect() {
    if (!client.isOpen) {
        try {
            await client.connect();
        } catch (err) {
            console.error('Redis connection error:', err);
            throw err;
        }
    }
    return client;
}

module.exports = { client, connect };

