#pragma once
#include <functional>
#include <string>
#include <vector>
using Drop = std::function<void(std::vector<std::string>)>;
#ifdef __APPLE__
void register_drop(void *view, Drop receive);
#elif defined(_WIN32)
#include <wrl.h>
inline void register_drop(void *controller, Drop receive) {
    using namespace Microsoft::WRL;
    ComPtr<ICoreWebView2> browser;
    if (FAILED(static_cast<ICoreWebView2Controller *>(controller)->get_CoreWebView2(&browser)))
        return;
    EventRegistrationToken token{};
    browser->add_WebMessageReceived(
        Callback<ICoreWebView2WebMessageReceivedEventHandler>(
            [receive](ICoreWebView2 *, ICoreWebView2WebMessageReceivedEventArgs *args) -> HRESULT {
                ComPtr<ICoreWebView2WebMessageReceivedEventArgs2> extra;
                ComPtr<ICoreWebView2ObjectCollectionView> items;
                if (FAILED(args->QueryInterface(IID_PPV_ARGS(&extra))) ||
                    FAILED(extra->get_AdditionalObjects(&items)) || !items)
                    return S_OK;
                UINT32 count = 0;
                items->get_Count(&count);
                if (!count)
                    return S_OK;
                std::vector<std::string> paths;
                for (UINT32 i = 0; i < count; ++i) {
                    ComPtr<IUnknown> object;
                    ComPtr<ICoreWebView2File> file;
                    LPWSTR path = nullptr;
                    if (SUCCEEDED(items->GetValueAtIndex(i, &object)) && object &&
                        SUCCEEDED(object.As(&file)) && SUCCEEDED(file->get_Path(&path)) && path) {
                        paths.push_back(std::filesystem::path(path).u8string());
                        CoTaskMemFree(path);
                    }
                }
                receive(std::move(paths));
                return S_OK;
            })
            .Get(),
        &token);
}
#endif
