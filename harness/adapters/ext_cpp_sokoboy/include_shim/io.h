#pragma once
#include <unistd.h>
#include <cstdint>
#include <cassert>
#include <cstddef>
#include <climits>

#ifndef __declspec
#define __declspec(x)
#endif
#ifndef abstract
#define abstract
#endif
#ifndef _ASSERT
#define _ASSERT(x) assert(x)
#endif
#ifndef _MAX_PATH
#define _MAX_PATH PATH_MAX
#endif
#ifndef _countof
template <typename T, std::size_t N>
constexpr std::size_t _countof(const T (&)[N]) noexcept { return N; }
#endif
#ifndef _O_U16TEXT
#define _O_U16TEXT 0
#endif
#ifndef _setmode
#define _setmode(a, b) (0)
#endif
#ifndef _fileno
#define _fileno(f) fileno(f)
#endif
