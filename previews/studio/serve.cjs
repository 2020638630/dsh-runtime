'use strict'
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/preview.css', ['preview.css', 'text/css; charset=utf-8']],
  ['/preview.js', ['preview.js', 'text/javascript; charset=utf-8']],
  ['/studio-client.js', ['studio-client.js', 'text/javascript; charset=utf-8']],
  ['/sample-art.json', ['sample-art.json', 'application/json']],
  ['/react.js', ['node_modules/react/umd/react.production.min.js', 'text/javascript']],
  ['/react-dom.js', ['node_modules/react-dom/umd/react-dom.production.min.js', 'text/javascript']],
])
const port = Number(process.env.PORT || 4173)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535')
http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
  const file = publicFiles.get(req.url)
  if (!file || !['GET', 'HEAD'].includes(req.method)) return res.writeHead(404).end()
  const [filename, mime] = file
  fs.readFile(path.join(__dirname, filename), (err, bytes) => {
    if (err) return res.writeHead(500).end('Preview file unavailable. Run npm ci first.')
    res.writeHead(200, { 'Content-Type': mime, 'Content-Length': bytes.length })
    res.end(req.method === 'HEAD' ? undefined : bytes)
  })
}).listen(port, '127.0.0.1', () => console.log('Studio visual preview: http://127.0.0.1:' + port + '/'))
