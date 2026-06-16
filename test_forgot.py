import urllib.request
import urllib.error
import json

# Bypass system proxies
proxy_support = urllib.request.ProxyHandler({})
opener = urllib.request.build_opener(proxy_support)
urllib.request.install_opener(opener)

data = json.dumps({'email': 'googlereset@example.com'}).encode('utf-8')
headers = {
    'Content-Type': 'application/json',
    'Origin': 'http://localhost:3000',
    'Referer': 'http://localhost:3000/'
}

for host in ['127.0.0.1', '[::1]']:
    url = f"http://{host}:3000/api/auth/forgot-password"
    print(f"Trying connection to {url}...")
    req = urllib.request.Request(url, data=data, headers=headers, method='POST')
    try:
        with urllib.request.urlopen(req) as response:
            print(f"Success from {host}:", response.read().decode())
            break
    except urllib.error.HTTPError as e:
        print(f"HTTPError from {host}: status={e.code}, body={e.read().decode()}")
        break
    except Exception as e:
        print(f"Error from {host}: {e}")
