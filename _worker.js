export default {
    async fetch(request, env) {
        try {
            const url = new URL(request.url);
            const mytoken = env.TOKEN || 'passwd';

            // 根路径固定返回 nginx 伪装页面
            if (url.pathname === '/') {
                return createResponse(
                    nginxHTML(),
                    200,
                    { 'Content-Type': 'text/html; charset=UTF-8' }
                );
            }

            // 只允许 GET 请求
            if (request.method !== 'GET') {
                return createResponse(
                    '405 Method Not Allowed',
                    405,
                    { 'Allow': 'GET' }
                );
            }

            // 支持 /TOKEN 和 ?token=TOKEN 两种认证方式
            const queryToken = url.searchParams.get('token');
            const token = url.pathname === `/${mytoken}`
                ? mytoken
                : queryToken;

            // 未提供 token 时隐藏服务存在，返回 404
            if (token === null) {
                return createResponse('404 Not Found', 404);
            }

            // 提供了错误 token 时返回 403
            if (token !== mytoken) {
                return createResponse('403 Forbidden', 403);
            }

            // 认证通过后再检查 KV，避免向未授权访问者暴露服务配置
            if (!env.KV) {
                console.error('KV 命名空间未绑定');
                return createResponse('服务器配置错误', 500);
            }

            const fileName = url.pathname.startsWith('/')
                ? url.pathname.substring(1)
                : url.pathname;

            switch (fileName) {
                case 'config':
                case mytoken:
                    return createResponse(
                        configHTML(url.hostname, mytoken),
                        200,
                        { 'Content-Type': 'text/html; charset=UTF-8' }
                    );
                default:
                    return await readFile(env.KV, fileName);
            }
        } catch (error) {
            console.error('Worker internal error:', error);
            return createResponse('Internal Server Error', 500);
        }
    }
};

/**
 * 从 KV 中读取文本。
 * @param {Object} KV Cloudflare KV 命名空间
 * @param {string} fileName KV 键名
 */
async function readFile(KV, fileName) {
    const value = await KV.get(fileName);

    if (value === null) {
        return createResponse('404 Not Found', 404);
    }

    return createResponse(value);
}

/**
 * 创建 HTTP 响应。
 * @param {string} body 响应正文
 * @param {number} status HTTP 状态码
 * @param {Object} additionalHeaders 额外响应头
 */
function createResponse(body, status = 200, additionalHeaders = {}) {
    const headers = {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        ...additionalHeaders
    };

    return new Response(body, { status, headers });
}

/**
 * nginx 默认欢迎页面，用于根路径伪装。
 */
function nginxHTML() {
    return `
<!DOCTYPE html>
<html>
<head>
    <title>Welcome to nginx!</title>
    <style>
        body {
            width: 35em;
            margin: 0 auto;
            font-family: Tahoma, Verdana, Arial, sans-serif;
        }
    </style>
</head>
<body>
    <h1>Welcome to nginx!</h1>
    <p>If you see this page, the nginx web server is successfully installed and
    working. Further configuration is required.</p>

    <p>For online documentation and support please refer to
    <a href="http://nginx.org/">nginx.org</a>.<br/>
    Commercial support is available at
    <a href="http://nginx.com/">nginx.com</a>.</p>

    <p><em>Thank you for using nginx.</em></p>
</body>
</html>
    `;
}

/**
 * 生成极简只读配置页面。
 * @param {string} domain 服务域名
 * @param {string} token 认证 token
 */
function configHTML(domain, token) {
    return `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CF-Workers-TEXT2KV 配置信息</title>
    <style>
        body {
            width: 35em;
            margin: 0 auto;
            font-family: Tahoma, Verdana, Arial, sans-serif;
        }
    </style>
</head>
<body>
    <h1>TEXT2KV 配置信息</h1>

    <p>
        服务域名: ${domain}<br><br>
        在线文档查询:<br>
        https://${domain}/<input type="text" id="keyword" placeholder="请输入要查询的文档">?token=***
        <button type="button" onclick="viewDocument()">查看文档内容</button>
        <button type="button" onclick="copyDocumentURL()">复制文档地址</button>
    </p>

    <script>
        function getDocumentURL() {
            const keyword = document.getElementById('keyword').value.trim();
            return 'https://${domain}/' + keyword + '?token=${token}';
        }

        function viewDocument() {
            window.open(getDocumentURL(), '_blank');
        }

        function copyDocumentURL() {
            navigator.clipboard.writeText(getDocumentURL());
        }
    </script>
</body>
</html>
    `;
}
