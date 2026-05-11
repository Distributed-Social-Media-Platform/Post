const express = require('express');
const app = express();

app.use(express.json());

app.use('/posts',   require('./routes/posts'));
app.use('/follow',  require('./routes/follow'));
app.use('/likes',   require('./routes/likes'));

app.get('/health', (_, res) => res.json({ status: 'ok' }));

module.exports = app;
