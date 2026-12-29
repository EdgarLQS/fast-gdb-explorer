#include "process.hpp"
#include <reproc++/run.hpp>
#include <stdexcept>
#include <string>
#include <vector>

namespace explorer {
std::string run(const std::string &exe, const std::string &request) {
    reproc::options opts;
    opts.input = {reinterpret_cast<const uint8_t *>(request.data()), request.size()};
    std::string out, errors;
    auto [status, ec] = reproc::run(std::vector<std::string>{exe}, opts, reproc::sink::string(out),
                                    reproc::sink::string(errors));
    if (ec)
        throw std::runtime_error(ec.message());
    if (status || out.empty())
        throw std::runtime_error("Runner failed (" + std::to_string(status) + ") " + errors);
    return out;
}
} // namespace explorer
