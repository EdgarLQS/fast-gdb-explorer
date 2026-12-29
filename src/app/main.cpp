#include "environment.hpp"
#include "page.hpp"
#include <iostream>
#include <webview/webview.h>
#ifdef ENABLE_RUNNER
#include "bridge.hpp"
#endif

#ifdef _WIN32
int WINAPI WinMain(HINSTANCE, HINSTANCE, LPSTR, int) {
#else
int main() {
#endif
    try {
        webview::webview window(false, nullptr);
        window.set_title("fast-gdb Explorer");
        window.set_size(1160, 760, WEBVIEW_HINT_NONE);
        window.set_size(780, 540, WEBVIEW_HINT_MIN);
        window.bind("explorerEnvironment",
                    [](const std::string &) { return explorer::environment_json(); });
#ifdef ENABLE_RUNNER
        explorer::Bridge bridge;
        bridge.bind(window);
#endif
        window.set_html(page);
        window.run();
    } catch (const std::exception &error) {
#ifdef _WIN32
        MessageBoxA(nullptr, error.what(), "fast-gdb Explorer", MB_ICONERROR);
#else
        std::cerr << error.what() << '\n';
#endif
        return 1;
    }
    return 0;
}
