// TEST ONLY: records what the hooks would send to Meta
const http = require('http');
http.createServer((req, res) => {
  let b = ''; req.on('data', c => b += c); req.on('end', () => {
    require('fs').appendFileSync(process.argv[2], req.method + ' ' + req.url + '\n' + b + '\n');
    res.writeHead(200, {'content-type':'application/json'}); res.end('{"events_received":1}');
  });
}).listen(Number(process.argv[3]));
