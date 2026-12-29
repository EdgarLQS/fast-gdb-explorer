#include "environment.hpp"
#include "page.hpp"
#include <iostream>
#include <string_view>

int main() {
    const std::string_view html(page);
    if (html.find("window.explorerEnvironment") == html.npos ||
        html.find("@STYLE@") != html.npos || html.find("@SCRIPT@") != html.npos)
        return 1;
    std::cout << explorer::environment_json();
}
