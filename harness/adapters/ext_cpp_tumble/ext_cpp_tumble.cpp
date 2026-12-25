// ext_cpp_tumble.cpp — Deterministic C++20 open-tas-bench adapter for isaac-mason/tumble
// Upstream: https://github.com/isaac-mason/tumble (MIT, commit ddc0239381f3674e6013caae4ea58c48ea1d391b)
// Build: g++ -std=c++20 -O2 -ffp-contract=off -fno-fast-math -DTUMBLE_SIMD_NONE -I<tumble_root> ext_cpp_tumble.cpp libtumble.a -o ext_cpp_tumble

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iomanip>
#include <sstream>
#include <string>
#include <vector>

#include "tumble/tumble.h"

using namespace tumble;

namespace {

constexpr const char *kGameId = "ext_cpp_tumble";
constexpr const char *kCommitSha = "ddc02393";
constexpr const char *kVerifiedAt = "2026-12-25T21:00:00Z";
constexpr int kTickRateHz = 60;
constexpr float kDt = 1.0f / 60.0f;
constexpr int kTotalSteps = 180;
constexpr int kNumSlots = 6;
constexpr std::array<int, kNumSlots> kSlotSteps = {0, 12, 24, 36, 48, 60};
constexpr float kImpulseScale = 0.5f;

// ---------------------------------------------------------------------------
// Minimal self-contained SHA-256 (FIPS 180-4)
// ---------------------------------------------------------------------------
class Sha256 {
  public:
    Sha256() { reset(); }

    void reset() {
        h_ = {0x6a09e667u, 0xbb67ae85u, 0x3c6ef372u, 0xa54ff53au,
              0x510e527fu, 0x9b05688cu, 0x1f83d9abu, 0x5be0cd19u};
        buf_len_ = 0;
        bit_len_ = 0;
    }

    void update(const void *data, size_t len) {
        const auto *bytes = static_cast<const uint8_t *>(data);
        for (size_t i = 0; i < len; ++i) {
            buf_[buf_len_++] = bytes[i];
            if (buf_len_ == 64) {
                transform(buf_.data());
                bit_len_ += 512;
                buf_len_ = 0;
            }
        }
    }

    void update_str(const std::string &s) { update(s.data(), s.size()); }

    void update_u32(uint32_t v) {
        uint8_t b[4] = {
            static_cast<uint8_t>(v & 0xffu),
            static_cast<uint8_t>((v >> 8) & 0xffu),
            static_cast<uint8_t>((v >> 16) & 0xffu),
            static_cast<uint8_t>((v >> 24) & 0xffu),
        };
        update(b, 4);
    }

    void update_i32(int32_t v) { update_u32(static_cast<uint32_t>(v)); }

    void update_f32(float v) {
        uint32_t bits = 0;
        std::memcpy(&bits, &v, sizeof(bits));
        // Normalize -0.0f to +0.0f for canonical hashing
        if (bits == 0x80000000u) bits = 0u;
        update_u32(bits);
    }

    void update_vec3(Vec3f v) {
        update_f32(vec3f::x(v));
        update_f32(vec3f::y(v));
        update_f32(vec3f::z(v));
    }

    void update_quat(Quatf q) {
        update_f32(quatf::x(q));
        update_f32(quatf::y(q));
        update_f32(quatf::z(q));
        update_f32(quatf::w(q));
    }

    std::string hex_digest() {
        uint64_t total_bits = bit_len_ + static_cast<uint64_t>(buf_len_) * 8;
        buf_[buf_len_++] = 0x80u;
        if (buf_len_ > 56) {
            while (buf_len_ < 64) buf_[buf_len_++] = 0u;
            transform(buf_.data());
            buf_len_ = 0;
        }
        while (buf_len_ < 56) buf_[buf_len_++] = 0u;
        for (int i = 7; i >= 0; --i) {
            buf_[buf_len_++] = static_cast<uint8_t>((total_bits >> (i * 8)) & 0xffu);
        }
        transform(buf_.data());

        static constexpr char kHex[] = "0123456789abcdef";
        std::string out;
        out.reserve(64);
        for (uint32_t w : h_) {
            for (int i = 3; i >= 0; --i) {
                uint8_t byte = static_cast<uint8_t>((w >> (i * 8)) & 0xffu);
                out.push_back(kHex[(byte >> 4) & 0xfu]);
                out.push_back(kHex[byte & 0xfu]);
            }
        }
        return out;
    }

  private:
    static inline uint32_t rotr(uint32_t x, uint32_t n) { return (x >> n) | (x << (32 - n)); }

    void transform(const uint8_t *block) {
        static constexpr std::array<uint32_t, 64> K = {
            0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u, 0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
            0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u, 0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
            0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu, 0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
            0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u, 0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
            0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u, 0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
            0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u, 0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
            0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u, 0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
            0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u, 0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u};

        uint32_t w[64];
        for (int i = 0; i < 16; ++i) {
            w[i] = (static_cast<uint32_t>(block[i * 4]) << 24) |
                   (static_cast<uint32_t>(block[i * 4 + 1]) << 16) |
                   (static_cast<uint32_t>(block[i * 4 + 2]) << 8) |
                   (static_cast<uint32_t>(block[i * 4 + 3]));
        }
        for (int i = 16; i < 64; ++i) {
            uint32_t s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >> 3);
            uint32_t s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16] + s0 + w[i - 7] + s1;
        }

        uint32_t a = h_[0], b = h_[1], c = h_[2], d = h_[3];
        uint32_t e = h_[4], f = h_[5], g = h_[6], h = h_[7];

        for (int i = 0; i < 64; ++i) {
            uint32_t S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            uint32_t ch = (e & f) ^ ((~e) & g);
            uint32_t temp1 = h + S1 + ch + K[i] + w[i];
            uint32_t S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
            uint32_t temp2 = S0 + maj;

            h = g;
            g = f;
            f = e;
            e = d + temp1;
            d = c;
            c = b;
            b = a;
            a = temp1 + temp2;
        }

        h_[0] += a;
        h_[1] += b;
        h_[2] += c;
        h_[3] += d;
        h_[4] += e;
        h_[5] += f;
        h_[6] += g;
        h_[7] += h;
    }

    std::array<uint32_t, 8> h_{};
    std::array<uint8_t, 64> buf_{};
    size_t buf_len_ = 0;
    uint64_t bit_len_ = 0;
};

// ---------------------------------------------------------------------------
// Deterministic PRNG (SplitMix64)
// ---------------------------------------------------------------------------
struct Rng {
    uint64_t state;
    explicit Rng(uint64_t seed) : state(seed) {}
    uint64_t next_u64() {
        uint64_t z = (state += 0x9e3779b97f4a7c15ULL);
        z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
        z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
        return z ^ (z >> 31);
    }
    int next_int(int lo, int hi) {
        uint64_t span = static_cast<uint64_t>(hi - lo + 1);
        return lo + static_cast<int>(next_u64() % span);
    }
    float next_f01() {
        return static_cast<float>(next_u64() >> 40) * (1.0f / 16777216.0f);
    }
    float next_normal() {
        // Box-Muller (deterministic standard libm calls)
        float u1 = std::max(1e-6f, next_f01());
        float u2 = next_f01();
        return std::sqrt(-2.0f * std::log(u1)) * std::cos(6.2831853f * u2);
    }
};

// ---------------------------------------------------------------------------
// Scenario & Impulse Types
// ---------------------------------------------------------------------------
enum class Scenario {
    BowlingStrike,
    TowerCollapse,
};

struct Impulse {
    int32_t ix = 0;
    int32_t iy = 0;
    int32_t iz = 0;
};

using ActionPlan = std::array<Impulse, kNumSlots>;

struct ScenarioBounds {
    int ix_min, ix_max;
    int iy_min, iy_max;
    int iz_min, iz_max;
    int total_targets;
    const char *level_id;
    const char *short_name;
};

ScenarioBounds get_bounds(Scenario s) {
    if (s == Scenario::BowlingStrike) {
        return {-100, 100, 0, 80, -40, 140, 10, "tumble_bowling_strike_10pin", "bowling_strike"};
    }
    return {-100, 100, 0, 110, -40, 140, 12, "tumble_tower_collapse_12block", "tower_collapse"};
}

Impulse clamp_impulse(const Impulse &u, const ScenarioBounds &b) {
    return {
        std::clamp<int32_t>(u.ix, b.ix_min, b.ix_max),
        std::clamp<int32_t>(u.iy, b.iy_min, b.iy_max),
        std::clamp<int32_t>(u.iz, b.iz_min, b.iz_max),
    };
}

inline float up_y_from_quat(Quatf q) {
    const float qx = quatf::x(q);
    const float qz = quatf::z(q);
    return 1.0f - 2.0f * (qx * qx + qz * qz);
}

struct EvalResult {
    double score = 0.0;
    int knocked = 0;
    int total_targets = 0;
    int clear_step = -1;
    bool solved = false;
    float sum_displacement = 0.0f;
    float sum_height_drop = 0.0f;
    float striker_max_y = 0.0f;
    int sum_impulse_l1 = 0;
    int active_slots = 0;
    std::string det_hash;
    std::string actions_json;
    std::string actions_sha256;
};

std::string format_actions_json(const ActionPlan &plan) {
    std::ostringstream oss;
    oss << "[";
    for (int step = 0; step < kTotalSteps; ++step) {
        if (step > 0) oss << ",";
        Impulse imp{0, 0, 0};
        for (int k = 0; k < kNumSlots; ++k) {
            if (kSlotSteps[k] == step) {
                imp = plan[k];
                break;
            }
        }
        oss << "[" << imp.ix << "," << imp.iy << "," << imp.iz << "]";
    }
    oss << "]";
    return oss.str();
}

EvalResult simulate(Scenario scenario, const ActionPlan &plan, bool compute_hash) {
    const ScenarioBounds bounds = get_bounds(scenario);
    WorldSettings settings = world_settings::create();
    const uint32_t moving = world_settings::add_object_layer(settings, world_settings::add_broadphase_layer(settings));
    const uint32_t not_moving = world_settings::add_object_layer(settings, world_settings::add_broadphase_layer(settings));
    world_settings::enable_collision(settings, moving, moving);
    world_settings::enable_collision(settings, moving, not_moving);
    World *world = world::create(settings);

    std::vector<Ref<Shape>> held_shapes;
    std::vector<RigidBody *> targets;
    std::vector<Vec3f> rest_pos;

    if (scenario == Scenario::BowlingStrike) {
        Ref<Shape> ground = box::create({.half_extents = vec3f::make(12.0f, 0.5f, 22.0f)});
        Ref<Shape> side_wall = box::create({.half_extents = vec3f::make(0.3f, 0.75f, 16.0f)});
        Ref<Shape> back_wall = box::create({.half_extents = vec3f::make(3.7f, 1.0f, 0.3f)});
        Ref<Shape> deflector = box::create({.half_extents = vec3f::make(0.58f, 0.45f, 0.35f)});
        Ref<Shape> pin_shape = box::create({.half_extents = vec3f::make(0.12f, 0.55f, 0.12f)});
        held_shapes = {ground, side_wall, back_wall, deflector, pin_shape};

        rigid_body::create(*world, {.shape = ground, .object_layer = not_moving, .motion_type = MotionType::STATIC,
                                    .position = vec3f::make(0.0f, -0.5f, 8.0f), .friction = 0.15f, .restitution = 0.20f});
        rigid_body::create(*world, {.shape = side_wall, .object_layer = not_moving, .motion_type = MotionType::STATIC,
                                    .position = vec3f::make(-3.4f, 0.75f, 6.0f), .friction = 0.20f, .restitution = 0.55f});
        rigid_body::create(*world, {.shape = side_wall, .object_layer = not_moving, .motion_type = MotionType::STATIC,
                                    .position = vec3f::make(3.4f, 0.75f, 6.0f), .friction = 0.20f, .restitution = 0.55f});
        rigid_body::create(*world, {.shape = back_wall, .object_layer = not_moving, .motion_type = MotionType::STATIC,
                                    .position = vec3f::make(0.0f, 1.0f, 16.5f), .friction = 0.25f, .restitution = 0.35f});
        rigid_body::create(*world, {.shape = deflector, .object_layer = not_moving, .motion_type = MotionType::STATIC,
                                    .position = vec3f::make(0.0f, 0.45f, 5.2f), .friction = 0.30f, .restitution = 0.40f});

        constexpr float z0 = 10.6f;
        constexpr float dz = 0.72f;
        constexpr float dx = 0.74f;
        for (int row = 0; row < 4; ++row) {
            float z = z0 + static_cast<float>(row) * dz;
            float x_start = -0.5f * static_cast<float>(row) * dx;
            for (int col = 0; col <= row; ++col) {
                float x = x_start + static_cast<float>(col) * dx;
                Vec3f p = vec3f::make(x, 0.55f, z);
                RigidBody *pin = rigid_body::create(*world, {.shape = pin_shape, .object_layer = moving,
                                                             .motion_type = MotionType::DYNAMIC, .position = p,
                                                             .friction = 0.35f, .restitution = 0.25f, .mass = 1.4f});
                targets.push_back(pin);
                rest_pos.push_back(p);
            }
        }
    } else {
        Ref<Shape> ground = box::create({.half_extents = vec3f::make(12.0f, 0.5f, 22.0f)});
        Ref<Shape> side_wall = box::create({.half_extents = vec3f::make(0.3f, 1.5f, 16.0f)});
        Ref<Shape> barricade = box::create({.half_extents = vec3f::make(1.85f, 0.42f, 0.32f)});
        Ref<Shape> pillar0 = box::create({.half_extents = vec3f::make(0.25f, 0.50f, 0.30f)});
        Ref<Shape> beam1 = box::create({.half_extents = vec3f::make(0.64f, 0.18f, 0.30f)});
        Ref<Shape> pillar2 = box::create({.half_extents = vec3f::make(0.22f, 0.50f, 0.28f)});
        Ref<Shape> beam3 = box::create({.half_extents = vec3f::make(0.56f, 0.18f, 0.28f)});
        Ref<Shape> crown4 = box::create({.half_extents = vec3f::make(0.22f, 0.40f, 0.24f)});
        held_shapes = {ground, side_wall, barricade, pillar0, beam1, pillar2, beam3, crown4};

        rigid_body::create(*world, {.shape = ground, .object_layer = not_moving, .motion_type = MotionType::STATIC,
                                    .position = vec3f::make(0.0f, -0.5f, 8.0f), .friction = 0.40f, .restitution = 0.15f});
        rigid_body::create(*world, {.shape = side_wall, .object_layer = not_moving, .motion_type = MotionType::STATIC,
                                    .position = vec3f::make(-4.2f, 1.5f, 6.0f), .friction = 0.20f, .restitution = 0.60f});
        rigid_body::create(*world, {.shape = side_wall, .object_layer = not_moving, .motion_type = MotionType::STATIC,
                                    .position = vec3f::make(4.2f, 1.5f, 6.0f), .friction = 0.20f, .restitution = 0.60f});
        rigid_body::create(*world, {.shape = barricade, .object_layer = not_moving, .motion_type = MotionType::STATIC,
                                    .position = vec3f::make(0.0f, 0.42f, 5.2f), .friction = 0.35f, .restitution = 0.35f});

        constexpr float zc = 10.6f;
        auto add_block = [&](Ref<Shape> sh, float x, float y, float z, float mass) {
            Vec3f p = vec3f::make(x, y, z);
            RigidBody *b = rigid_body::create(*world, {.shape = sh, .object_layer = moving,
                                                       .motion_type = MotionType::DYNAMIC, .position = p,
                                                       .friction = 0.55f, .restitution = 0.10f, .mass = mass});
            targets.push_back(b);
            rest_pos.push_back(p);
        };
        // Layer 0 (y=0.50, top=1.00)
        add_block(pillar0, -1.30f, 0.50f, zc, 1.6f);
        add_block(pillar0, 0.00f, 0.50f, zc, 1.6f);
        add_block(pillar0, 1.30f, 0.50f, zc, 1.6f);
        // Layer 1 (y=1.18, top=1.36)
        add_block(beam1, -0.65f, 1.18f, zc, 1.5f);
        add_block(beam1, 0.65f, 1.18f, zc, 1.5f);
        // Layer 2 (y=1.86, top=2.36)
        add_block(pillar2, -1.10f, 1.86f, zc, 1.3f);
        add_block(pillar2, 0.00f, 1.86f, zc, 1.3f);
        add_block(pillar2, 1.10f, 1.86f, zc, 1.3f);
        // Layer 3 (y=2.54, top=2.72)
        add_block(beam3, -0.55f, 2.54f, zc, 1.2f);
        add_block(beam3, 0.55f, 2.54f, zc, 1.2f);
        // Layer 4 (y=3.12, top=3.52)
        add_block(crown4, -0.45f, 3.12f, zc, 1.0f);
        add_block(crown4, 0.45f, 3.12f, zc, 1.0f);
    }

    const float striker_mass = (scenario == Scenario::BowlingStrike) ? 7.0f : 8.0f;
    const float striker_friction = (scenario == Scenario::BowlingStrike) ? 0.18f : 0.22f;
    Ref<Shape> striker_shape = sphere::create({.radius = 0.42f});
    held_shapes.push_back(striker_shape);
    RigidBody *striker = rigid_body::create(*world, {.shape = striker_shape, .object_layer = moving,
                                                     .motion_type = MotionType::DYNAMIC,
                                                     .position = vec3f::make(0.0f, 0.42f, 0.0f),
                                                     .friction = striker_friction, .restitution = 0.35f,
                                                     .mass = striker_mass});

    Sha256 hasher;
    if (compute_hash) {
        hasher.update_str(bounds.level_id);
        hasher.update_i32(kTotalSteps);
        hasher.update_i32(kTickRateHz);
    }

    int sum_l1 = 0;
    int active_slots = 0;
    for (int k = 0; k < kNumSlots; ++k) {
        int l1 = std::abs(plan[k].ix) + std::abs(plan[k].iy) + std::abs(plan[k].iz);
        sum_l1 += l1;
        if (l1 > 0) ++active_slots;
    }

    auto count_knocked = [&]() -> int {
        int n = 0;
        for (size_t i = 0; i < targets.size(); ++i) {
            Vec3f p = targets[i]->position;
            Vec3f r = rest_pos[i];
            float dx = vec3f::x(p) - vec3f::x(r);
            float dz = vec3f::z(p) - vec3f::z(r);
            float horiz = std::sqrt(dx * dx + dz * dz);
            float up_y = up_y_from_quat(targets[i]->quaternion);
            if (scenario == Scenario::BowlingStrike) {
                if (up_y < 0.707f || horiz > 0.80f || vec3f::y(p) < 0.38f) ++n;
            } else {
                float y_drop = vec3f::y(r) - vec3f::y(p);
                if (up_y < 0.707f || y_drop > 0.30f || horiz > 0.75f) ++n;
            }
        }
        return n;
    };

    int clear_step = -1;
    float striker_max_y = 0.42f;
    for (int step = 0; step < kTotalSteps; ++step) {
        for (int k = 0; k < kNumSlots; ++k) {
            if (kSlotSteps[k] == step) {
                const Impulse &u = plan[k];
                if (u.ix != 0 || u.iy != 0 || u.iz != 0) {
                    Vec3f imp = vec3f::make(static_cast<float>(u.ix) * kImpulseScale,
                                            static_cast<float>(u.iy) * kImpulseScale,
                                            static_cast<float>(u.iz) * kImpulseScale);
                    rigid_body::add_impulse(*world, striker, imp);
                }
                break;
            }
        }
        world::step(*world, kDt);
        striker_max_y = std::max(striker_max_y, vec3f::y(striker->position));

        if (clear_step < 0 && count_knocked() == bounds.total_targets) {
            clear_step = step + 1;
        }

        if (compute_hash) {
            hasher.update_i32(step);
            hasher.update_vec3(striker->position);
            hasher.update_quat(striker->quaternion);
            hasher.update_vec3(striker->motion_properties.linear_velocity);
            hasher.update_vec3(striker->motion_properties.angular_velocity);
            for (const RigidBody *t : targets) {
                hasher.update_vec3(t->position);
                hasher.update_quat(t->quaternion);
                hasher.update_vec3(t->motion_properties.linear_velocity);
                hasher.update_vec3(t->motion_properties.angular_velocity);
            }
        }
    }

    int final_knocked = count_knocked();
    float sum_disp = 0.0f;
    float sum_y_drop = 0.0f;
    for (size_t i = 0; i < targets.size(); ++i) {
        Vec3f p = targets[i]->position;
        Vec3f r = rest_pos[i];
        float dx = vec3f::x(p) - vec3f::x(r);
        float dy = vec3f::y(p) - vec3f::y(r);
        float dz = vec3f::z(p) - vec3f::z(r);
        sum_disp += std::sqrt(dx * dx + dy * dy + dz * dz);
        if (dy < 0.0f) sum_y_drop += -dy;
    }

    bool solved = (final_knocked == bounds.total_targets);
    double score = 0.0;
    if (scenario == Scenario::BowlingStrike) {
        score = static_cast<double>(final_knocked) * 100.0
                + (solved && clear_step > 0 ? 2.0 * static_cast<double>(kTotalSteps - clear_step) : 0.0)
                + std::min(40.0, static_cast<double>(sum_disp) * 2.5)
                - 0.04 * static_cast<double>(sum_l1);
    } else {
        score = static_cast<double>(final_knocked) * 100.0
                + (solved && clear_step > 0 ? 2.0 * static_cast<double>(kTotalSteps - clear_step) : 0.0)
                + std::min(40.0, static_cast<double>(sum_y_drop) * 5.0)
                - 0.04 * static_cast<double>(sum_l1);
    }

    EvalResult res;
    res.score = score;
    res.knocked = final_knocked;
    res.total_targets = bounds.total_targets;
    res.clear_step = clear_step;
    res.solved = solved;
    res.sum_displacement = sum_disp;
    res.sum_height_drop = sum_y_drop;
    res.striker_max_y = striker_max_y;
    res.sum_impulse_l1 = sum_l1;
    res.active_slots = active_slots;

    if (compute_hash) {
        hasher.update_i32(final_knocked);
        hasher.update_i32(clear_step);
        hasher.update_i32(sum_l1);
        res.det_hash = "sha256:" + hasher.hex_digest();
        res.actions_json = format_actions_json(plan);
        Sha256 ah;
        ah.update_str(res.actions_json);
        res.actions_sha256 = "sha256:" + ah.hex_digest();
    }

    world::destroy(world);
    held_shapes.clear();
    return res;
}

ActionPlan make_baseline_plan() {
    ActionPlan p{};
    p[0] = {0, 0, 110};
    return p;
}

ActionPlan optimize_tas(Scenario scenario, uint64_t seed, int rand_budget, int sa_budget, int &evals_out) {
    const ScenarioBounds b = get_bounds(scenario);
    Rng rng(seed);
    evals_out = 0;

    auto eval = [&](const ActionPlan &p) -> EvalResult {
        ++evals_out;
        return simulate(scenario, p, false);
    };

    ActionPlan best_plan = make_baseline_plan();
    EvalResult best_res = eval(best_plan);

    // Stage 1: Diverse random exploration (bank shots, arcs, multi-impulse combos)
    for (int i = 0; i < rand_budget; ++i) {
        ActionPlan cand{};
        int mode = i % 4;
        if (mode == 0) {
            // Single primary shot with optional side/vertical
            cand[0] = {rng.next_int(b.ix_min, b.ix_max),
                       rng.next_int(b.iy_min, b.iy_max),
                       rng.next_int(30, b.iz_max)};
        } else if (mode == 1) {
            // Two-pulse maneuver (dodge/arc then redirect)
            cand[0] = {rng.next_int(b.ix_min, b.ix_max),
                       rng.next_int(b.iy_min, b.iy_max),
                       rng.next_int(0, b.iz_max)};
            int k2 = rng.next_int(1, 3);
            cand[k2] = {rng.next_int(b.ix_min, b.ix_max),
                        rng.next_int(0, b.iy_max / 2),
                        rng.next_int(b.iz_min, b.iz_max)};
        } else {
            // Full multi-slot impulse schedule
            int active_k = rng.next_int(2, kNumSlots);
            for (int k = 0; k < active_k; ++k) {
                cand[k] = {rng.next_int(b.ix_min, b.ix_max),
                           rng.next_int(b.iy_min, b.iy_max),
                           rng.next_int(b.iz_min, b.iz_max)};
            }
        }
        EvalResult r = eval(cand);
        if (r.score > best_res.score) {
            best_res = r;
            best_plan = cand;
        }
    }

    // Stage 2: Elitist Simulated Annealing across all 6 slots
    ActionPlan cur_plan = best_plan;
    EvalResult cur_res = best_res;
    for (int iter = 0; iter < sa_budget; ++iter) {
        float progress = static_cast<float>(iter) / static_cast<float>(std::max(1, sa_budget - 1));
        float sigma = 38.0f * (1.0f - progress) + 3.0f;
        double temp = 18.0 * (1.0 - progress) + 0.2;

        ActionPlan cand = cur_plan;
        int mutate_count = (rng.next_f01() < 0.65f) ? 1 : 2;
        for (int m = 0; m < mutate_count; ++m) {
            int k = rng.next_int(0, kNumSlots - 1);
            cand[k].ix += static_cast<int32_t>(std::lround(rng.next_normal() * sigma));
            cand[k].iy += static_cast<int32_t>(std::lround(rng.next_normal() * sigma * 0.8f));
            cand[k].iz += static_cast<int32_t>(std::lround(rng.next_normal() * sigma));
            // Occasional zeroing to trim redundant energy
            if (rng.next_f01() < 0.08f && k > 0) {
                cand[k] = {0, 0, 0};
            }
            cand[k] = clamp_impulse(cand[k], b);
        }

        EvalResult r = eval(cand);
        double delta = r.score - cur_res.score;
        if (delta > 0.0 || (std::exp(delta / temp) > static_cast<double>(rng.next_f01()))) {
            cur_plan = cand;
            cur_res = r;
        }
        if (r.score > best_res.score) {
            best_res = r;
            best_plan = cand;
        }
    }

    // Stage 3: Deterministic coordinate-wise energy/timing polish
    for (int step_sz : {16, 8, 4, 2, 1}) {
        bool improved = true;
        int passes = 0;
        while (improved && passes < 2) {
            improved = false;
            ++passes;
            for (int k = 0; k < kNumSlots; ++k) {
                int *fields[3] = {&best_plan[k].ix, &best_plan[k].iy, &best_plan[k].iz};
                for (int f = 0; f < 3; ++f) {
                    int orig = *fields[f];
                    for (int dir : {-1, 1}) {
                        ActionPlan cand = best_plan;
                        int32_t nv = orig + dir * step_sz;
                        if (f == 0) cand[k].ix = nv;
                        else if (f == 1) cand[k].iy = nv;
                        else cand[k].iz = nv;
                        cand[k] = clamp_impulse(cand[k], b);
                        if (cand[k].ix == best_plan[k].ix &&
                            cand[k].iy == best_plan[k].iy &&
                            cand[k].iz == best_plan[k].iz) continue;
                        EvalResult r = eval(cand);
                        if (r.score > best_res.score + 1e-6) {
                            best_res = r;
                            best_plan = cand;
                            orig = (f == 0 ? cand[k].ix : (f == 1 ? cand[k].iy : cand[k].iz));
                            improved = true;
                        }
                    }
                }
            }
        }
    }

    return best_plan;
}

bool write_run_json(const std::string &path,
                    Scenario scenario,
                    uint64_t seed,
                    const char *agent_id,
                    const EvalResult &run1,
                    const EvalResult &run2,
                    int evals,
                    double opt_seconds,
                    const char *notes) {
    const ScenarioBounds b = get_bounds(scenario);
    bool match = (run1.det_hash == run2.det_hash) &&
                 (run1.actions_sha256 == run2.actions_sha256) &&
                 (run1.score == run2.score);
    if (!match) {
        std::fprintf(stderr, "ERROR: double-run mismatch for %s (%s)!\n", path.c_str(), agent_id);
        return false;
    }

    std::ofstream ofs(path);
    if (!ofs) {
        std::fprintf(stderr, "ERROR: cannot write %s\n", path.c_str());
        return false;
    }

    ofs << std::fixed << std::setprecision(6);
    ofs << "{\n";
    ofs << "  \"schema_version\": \"1.0\",\n";
    ofs << "  \"game_id\": \"" << kGameId << "\",\n";
    ofs << "  \"commit_sha\": \"" << kCommitSha << "\",\n";
    ofs << "  \"level_id\": \"" << b.level_id << "\",\n";
    ofs << "  \"rng_seed\": " << seed << ",\n";
    ofs << "  \"tick_rate_hz\": " << kTickRateHz << ",\n";
    ofs << "  \"actions\": " << run1.actions_json << ",\n";
    ofs << "  \"final_score\": " << run1.score << ",\n";
    ofs << "  \"frames_or_moves\": " << kTotalSteps << ",\n";
    ofs << "  \"metric_label\": \"composite_knockdown_score\",\n";
    ofs << "  \"higher_is_better\": true,\n";
    ofs << "  \"determinism_hash\": \"" << run1.det_hash << "\",\n";
    ofs << "  \"actions_sha256\": \"" << run1.actions_sha256 << "\",\n";
    ofs << "  \"agent_id\": \"" << agent_id << "\",\n";
    ofs << "  \"verified_at\": \"" << kVerifiedAt << "\",\n";
    ofs << "  \"verified_double_run\": true,\n";
    ofs << "  \"notes\": \"" << notes << "\",\n";
    ofs << "  \"extra\": {\n";
    ofs << "    \"scenario\": \"" << b.short_name << "\",\n";
    ofs << "    \"solved\": " << (run1.solved ? "true" : "false") << ",\n";
    ofs << "    \"knocked_targets\": " << run1.knocked << ",\n";
    ofs << "    \"total_targets\": " << run1.total_targets << ",\n";
    ofs << "    \"clear_step\": " << run1.clear_step << ",\n";
    ofs << "    \"sum_displacement_m\": " << run1.sum_displacement << ",\n";
    ofs << "    \"sum_height_drop_m\": " << run1.sum_height_drop << ",\n";
    ofs << "    \"striker_max_y_m\": " << run1.striker_max_y << ",\n";
    ofs << "    \"sum_impulse_l1\": " << run1.sum_impulse_l1 << ",\n";
    ofs << "    \"active_impulse_slots\": " << run1.active_slots << ",\n";
    ofs << "    \"impulse_slot_steps\": [0, 12, 24, 36, 48, 60],\n";
    ofs << "    \"impulse_scale_ns\": " << kImpulseScale << ",\n";
    ofs << "    \"action_encoding\": \"per-frame [ix, iy, iz] integer impulse units (scale 0.5 N*s)\",\n";
    ofs << "    \"search_evals\": " << evals << ",\n";
    ofs << "    \"opt_seconds\": " << opt_seconds << ",\n";
    ofs << "    \"double_run_hash_match\": true\n";
    ofs << "  }\n";
    ofs << "}\n";
    return true;
}

}  // namespace

int main(int argc, char **argv) {
    dispatch::init();

    std::string out_dir = ".";
    if (argc >= 2) out_dir = argv[1];

    // Stability check: verify 0-impulse episode leaves 0 targets knocked in both scenarios
    for (Scenario s : {Scenario::BowlingStrike, Scenario::TowerCollapse}) {
        ActionPlan zero{};
        EvalResult z = simulate(s, zero, false);
        std::printf("[stability] %s zero-impulse: knocked=%d/%d disp=%.4f y_drop=%.4f\n",
                    get_bounds(s).short_name, z.knocked, z.total_targets, z.sum_displacement, z.sum_height_drop);
        if (z.knocked != 0) {
            std::fprintf(stderr, "ERROR: %s is unstable at rest!\n", get_bounds(s).short_name);
            return 2;
        }
    }

    const uint64_t seed = 20261225ULL;
    const Scenario scenarios[2] = {Scenario::BowlingStrike, Scenario::TowerCollapse};

    for (Scenario s : scenarios) {
        const ScenarioBounds b = get_bounds(s);

        // 1. Baseline policy
        ActionPlan base_plan = make_baseline_plan();
        EvalResult base_r1 = simulate(s, base_plan, true);
        EvalResult base_r2 = simulate(s, base_plan, true);
        std::string base_path = out_dir + "/ext_cpp_tumble_" + b.short_name + "_baseline.json";
        if (!write_run_json(base_path, s, seed, "baseline_straight_impulse", base_r1, base_r2, 1, 0.0,
                            "isaac-mason/tumble (ddc02393, MIT) C++20 60Hz deterministic rigid-body adapter; baseline straight impulse.")) {
            return 3;
        }

        // 2. TAS-optimized policy
        auto t0 = std::chrono::steady_clock::now();
        int evals = 0;
        ActionPlan tas_plan = optimize_tas(s, seed, 240, 600, evals);
        auto t1 = std::chrono::steady_clock::now();
        double opt_s = std::chrono::duration<double>(t1 - t0).count();

        EvalResult tas_r1 = simulate(s, tas_plan, true);
        EvalResult tas_r2 = simulate(s, tas_plan, true);
        std::string tas_path = out_dir + "/ext_cpp_tumble_" + b.short_name + "_tas_opt.json";
        if (!write_run_json(tas_path, s, seed, "tas_sa_polish_opt", tas_r1, tas_r2, evals, opt_s,
                            "isaac-mason/tumble (ddc02393, MIT) C++20 60Hz deterministic rigid-body adapter; random+SA+coordinate polish TAS opt.")) {
            return 4;
        }

        std::printf("[%s] baseline: score=%.4f knocked=%d/%d clear=%d l1=%d max_y=%.2f hash=%s\n",
                    b.short_name, base_r1.score, base_r1.knocked, base_r1.total_targets,
                    base_r1.clear_step, base_r1.sum_impulse_l1, base_r1.striker_max_y, base_r1.det_hash.c_str());
        std::printf("[%s] tas_opt : score=%.4f knocked=%d/%d clear=%d l1=%d max_y=%.2f evals=%d time=%.2fs hash=%s\n",
                    b.short_name, tas_r1.score, tas_r1.knocked, tas_r1.total_targets,
                    tas_r1.clear_step, tas_r1.sum_impulse_l1, tas_r1.striker_max_y, evals, opt_s, tas_r1.det_hash.c_str());
        std::printf("[%s] delta   : %+.4f (%+d targets) actions_sha256=%s\n",
                    b.short_name, tas_r1.score - base_r1.score, tas_r1.knocked - base_r1.knocked,
                    tas_r1.actions_sha256.c_str());
    }

    return 0;
}
