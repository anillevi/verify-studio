/** Sample pages shared by the practice tenant and the offline preview. */

/** Shaped like IBM's master login page (same placeholders, labels and scripts), much shorter. */
export const MASTER_LOGIN = `<!DOCTYPE html>
<html>
<head>
<meta http-equiv="content-type" content="text/html; charset=UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="usc/css/stateless.css" />
<link rel="stylesheet" href="/template/v1.0/static/theme.css?themeId=@THEME_ID@" />
<meta name="action" content="@ACTION@">
<meta name="themeId" content="@THEME_ID@">
<meta name="errorMessage" content="@ERROR_MESSAGE@">
<meta name="username" content="@USERNAME@">
<title>$PRODUCT_NAME$</title>
</head>
<body>
    <div class="cs-content login">
        @PAGE_HEADER@
        <div class="login-main">
            <form id="login-main-form" class="login-fields input-centered" method="POST" action="">
                <label class="label" id="user-name-label" for="user-name-input">$LOGIN_USER_NAME$</label>
                <input id="user-name-input" type="text" name="username" autocomplete="username" />
                <label id="password-label" class="label" for="password-input">$LOGIN_PASSWORD$</label>
                <input id="password-input" type="password" name="password" autocomplete="current-password" />
                <button class="button" id="login-button" type="submit">$LOGIN_BUTTON$</button>
            </form>
            <div id="login-error-message" class="login-error-message"><p id="login-error-text" class="login-error-text"></p></div>
        </div>
        @PAGE_FOOTER@
    </div>
    <!-- Please do not move JS code from here, it may affect functionality -->
    <script type="text/javascript" src="/authsvc/mtfim/sps/static/v1/common.js"></script>
    <script type="text/javascript" src="/authsvc/mtfim/sps/static/v1/basicldapuser_login.js"></script>
</body>
</html>
`;
