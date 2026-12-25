// CloudFront Function (runtime cloudfront-js-2.0), attached to "Viewer request".
// S3 has no notion of folders, so /products/abc/ has to become /products/abc/index.html.
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  var host = request.headers.host.value;
  var needsSlash = !uri.endsWith('/') && !uri.split('/').pop().includes('.');

  if (host === 'hotmix.ma' || needsSlash) {
    var target = host === 'hotmix.ma' ? 'www.hotmix.ma' : host;
    return {
      statusCode: 308,
      statusDescription: 'Permanent Redirect',
      headers: { location: { value: 'https://' + target + uri + (needsSlash ? '/' : '') + queryString(request) } },
    };
  }

  if (uri.endsWith('/')) request.uri = uri + 'index.html';
  return request;
}

function queryString(request) {
  var query = request.rawQueryString();
  return query ? '?' + query : '';
}
