"""Audit the built CF TradeX site against a running local preview (stdlib only)."""
from html.parser import HTMLParser
import json
import sys
import urllib.request
from urllib.error import HTTPError
from urllib.parse import urljoin, urlparse
import xml.etree.ElementTree as ET

base = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4173'
def get(route, status=200):
    try:
        response = urllib.request.urlopen(base+route,timeout=10)
    except HTTPError as exc:
        response = exc
    assert response.status == status, (route,response.status)
    return response.read()

class Document(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.tags = []
        self.text = {}
        self.current = ''
        self.feed(source.decode())
    def handle_starttag(self, name, attrs):
        self.current = name
        self.tags.append((name,dict(attrs)))
    def handle_endtag(self, name):
        self.current = ''
    def handle_data(self, data):
        if self.current:
            self.text[self.current] = self.text.get(self.current,'') + data
    def select(self,name):
        return [attrs for tag,attrs in self.tags if tag==name]
    def metadata(self):
        return {tag.get('name',tag.get('property')):tag.get('content') for tag in self.select('meta')}

sitemap = get('/sitemap.xml')
urls = [n.text for n in ET.fromstring(sitemap).iterfind('.//{*}loc')]
assert urls and len(urls)==len(set(urls))
root = urlparse(urls[0])
origin = root.scheme+'://'+root.netloc
assert 'Sitemap: '+origin+'/sitemap.xml' in get('/robots.txt').decode()
seen_titles,seen_descriptions,links=set(),set(),set()
for url in urls:
    assert url.startswith(origin+'/')
    route=urlparse(url).path
    doc=Document(get(route))
    meta=doc.metadata()
    assert meta['robots']=='index,follow' and len(doc.select('h1'))==1,route
    level = 0
    for tag, _ in doc.tags:
        if tag in ('h1', 'h2', 'h3', 'h4', 'h5', 'h6'):
            current = int(tag[1])
            assert current <= level + 1, (route, level, tag)
            level = current
    title=doc.text['title']
    assert title not in seen_titles and meta['description'] not in seen_descriptions
    seen_titles.add(title)
    seen_descriptions.add(meta['description'])
    assert [t['href'] for t in doc.select('link') if t['rel']=='canonical']==[url]
    assert meta['og:url']==url and meta['og:title']==title and meta['twitter:card']=='summary_large_image'
    assert meta['og:image']==meta['twitter:image']
    schema=json.loads(doc.text['script'])
    assert schema['@context']=='https://schema.org'
    graph={item['@type']:item for item in schema['@graph']}
    assert graph['Organization']['name']=='CF TradeX'
    assert graph['WebSite']['url']==origin
    page=graph['FAQPage' if route=='/faq' else 'WebPage']
    assert page['name']==title and page['url']==url
    if route=='/faq':
        assert len(page['mainEntity'])==len(doc.select('summary'))
        assert all(q['acceptedAnswer']['text'] for q in page['mainEntity'])
    if route=='/':
        assert graph['SoftwareApplication']['applicationCategory']=='FinanceApplication'
    for a in doc.select('a'):
        link = urlparse(urljoin(url, a['href']))
        if (link.scheme, link.netloc) != (root.scheme, root.netloc):
            continue
        if link.fragment and link.path == route:
            assert any(attrs.get('id') == link.fragment for _, attrs in doc.tags), link
        if link.path.startswith('/'):
            links.add(link.path)
    print(route, title, '•', ', '.join(graph))
for path in sorted(links):
    get(path)
for path in ['/login','/register','/dashboard','/dashboard/bots','/verify-email','/forgot-password','/reset-password','/payment/success','/terms','/privacy','/risk-disclosure','/cati.html']:
    assert origin+path not in urls and 'noindex' in Document(get(path)).metadata()['robots'], path
get('/page-not-found-test',404)
assert urllib.request.urlopen(base+'/pricing/').url==base+'/pricing'
assert get('/cx/share.png').startswith(b'\x89PNG')
print(len(urls),'indexable documents,',len(links),'unique internal paths. XML, metadata, JSON-LD shape, links, private noindex, slash redirect and 404 passed.')
