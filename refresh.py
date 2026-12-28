"""Refresh static Pages headlines from fixed feeds, retaining recent items on failure."""
import datetime
import email.utils
import html
import json
import pathlib
import subprocess
import xml.etree.ElementTree as ET
from urllib.parse import urlsplit

feeds = ['https://news.gov.bc.ca/ministries/health/feed', 'https://news.ubc.ca/category/health-medicine/feed/']
folder = pathlib.Path(__file__).parent
target = (folder/'site' if (folder/'site').is_dir() else folder)/'news.json'
now = datetime.datetime.now(datetime.timezone.utc).timestamp() * 1000
items = {row['url']: row for row in json.loads(target.read_text()) if 0 <= now-row['date'] < 45*86400000}
for source, feed in enumerate(feeds):
    try:
        xml = subprocess.check_output(['curl','-fsS','--max-time','15','--retry','1',feed])
        entries = ET.fromstring(xml).findall('./channel/item')
    except (subprocess.CalledProcessError, ET.ParseError) as error:
        print(feed, error)
        continue
    for entry in entries[:8]:
        url = entry.findtext('link','').strip()
        title = html.unescape(entry.findtext('title','')).strip()
        if not title or urlsplit(url).scheme!='https' or urlsplit(url).netloc!=urlsplit(feed).netloc:
            continue
        try:
            date = int(email.utils.parsedate_to_datetime(entry.findtext('pubDate')).timestamp()*1000)
        except (TypeError, ValueError):
            continue
        if 0 <= now-date < 45*86400000:
            items[url] = dict(title=title,url=url,date=date,source=source)
rows = sorted(items.values(),key=lambda item:item['date'],reverse=True)[:12]
target.write_text(json.dumps(rows, ensure_ascii=False, indent=2)+'\n')
print(len(rows),'headlines')
