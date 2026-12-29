#include "process.hpp"
#include <nlohmann/json.hpp>
#include <iostream>
#include <filesystem>

using Json = nlohmann::json;

int main(int argc,char **argv) {
    if (argc!=4) return 2;
    const auto exe=std::filesystem::absolute(argv[1]).u8string();
    auto call=[&](Json req){
        const auto response=Json::parse(explorer::run(exe,req.dump()+"\n"));
        if (response.contains("error")) throw std::runtime_error(response.dump());
        return response;
    };
    Json req={{"path",argv[2]},{"action","catalog"}};
    auto catalog=call(req);
    if (catalog.at("layers").size()!=8 || catalog.at("files").empty()) return 3;
    req["layer"]="/TransportFD/roads";
    req["action"]="preview";
    auto data=call(req);
    if (data.at("rows").size()!=6 || data.at("rows")[0][0]!="1") return 4;
    req["action"]="benchmark";
    req["field"]="name";
    req["where"]="status = 'OPEN'";
    req["repeats"]=2;
    auto result=call(req);
    std::cout<<result.dump()<<std::endl;
    if (!result.at("consistent").get<bool>() || result.at("count")!=4 ||
        result.at("fast").at("samples").size()!=2) return 5;
    if (std::string(argv[3])=="ON" && result.at("gdalCount")!=4) return 6;
    req["where"]="status = 'missing'";
    if (call(req).at("count")!=0) return 7;
}
