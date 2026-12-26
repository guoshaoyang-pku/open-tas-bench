#include <utils/bitmap_io.h>

picross::OutputGrid import_bitmap_pbm(const std::string&, const picross::io::ErrorHandler& eh) noexcept {
    if (eh) eh(picross::io::ErrorCode::FILE_ERROR, "PBM import disabled in headless adapter build");
    return picross::OutputGrid(0, 0);
}

bool export_bitmap_pbm(const std::string&, const picross::OutputGrid&, const picross::io::ErrorHandler& eh) noexcept {
    if (eh) eh(picross::io::ErrorCode::FILE_ERROR, "PBM export disabled in headless adapter build");
    return false;
}
