#include "Fx2D/Scene.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <memory>
#include <sstream>
#include <string>
#include <vector>

namespace {

// Deterministic SplitMix64 PRNG for level seeding only (zero RNG during physics step)
struct SeedRng {
    uint64_t state;
    explicit SeedRng(uint64_t s) : state(s ? s : 0x9E3779B97F4A7C15ULL) {}
    uint64_t next_u64() {
        uint64_t z = (state += 0x9E3779B97F4A7C15ULL);
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;
        return z ^ (z >> 31);
    }
    float uniform(float lo, float hi) {
        double u = static_cast<double>(next_u64() >> 11) * (1.0 / 9007199254740992.0);
        return static_cast<float>(lo + (hi - lo) * u);
    }
};

// Bit-exact FNV-1a 64-bit state digest over float/double bits
struct BitHash {
    uint64_t h = 14695981039346656037ULL;
    void mix_bytes(const void* data, size_t n) {
        const auto* p = static_cast<const uint8_t*>(data);
        for (size_t i = 0; i < n; ++i) {
            h ^= p[i];
            h *= 1099511628211ULL;
        }
    }
    void mix_f32(float v) {
        uint32_t bits = 0;
        std::memcpy(&bits, &v, sizeof(bits));
        mix_bytes(&bits, sizeof(bits));
    }
    void mix_entity(const std::shared_ptr<FxEntity>& e) {
        mix_f32(e->pose.x());
        mix_f32(e->pose.y());
        mix_f32(e->pose.z());
        mix_f32(e->velocity.x());
        mix_f32(e->velocity.y());
        mix_f32(e->velocity.z());
    }
};

struct BodyCfg {
    float mass = 1.0f;
    float elasticity = 0.0f;
    float static_friction = 0.5f;
    float dynamic_friction = 0.4f;
    float vel_damping = 0.0f;
    bool ccd = false;
    int32_t collision_group = 0;
};

std::shared_ptr<FxEntity> add_box(FxScene& scene, const std::string& name,
                                  const FxVec2f& pos, const FxVec2f& size,
                                  float theta = 0.0f, const BodyCfg& cfg = {}) {
    auto e = std::make_shared<FxEntity>(name);
    e->set_visual_geometry(FxVisualShape(size));
    e->set_collision_geometry(FxCollisionShape(size));
    e->set_init_pose(FxVec3f{pos.x(), pos.y(), theta});
    e->set_mass(cfg.mass);
    e->set_inertia();
    e->elasticity = cfg.elasticity;
    e->static_friction = cfg.static_friction;
    e->dynamic_friction = cfg.dynamic_friction;
    e->vel_damping = cfg.vel_damping;
    e->enable_ccd = cfg.ccd;
    e->collision_group = cfg.collision_group;
    scene.add_entity(e);
    e->reset();
    return e;
}

std::shared_ptr<FxEntity> add_circle(FxScene& scene, const std::string& name,
                                     const FxVec2f& pos, float radius,
                                     const BodyCfg& cfg = {}) {
    auto e = std::make_shared<FxEntity>(name);
    e->set_visual_geometry(FxVisualShape(radius));
    e->set_collision_geometry(FxCollisionShape(radius));
    e->set_init_pose(FxVec3f{pos.x(), pos.y(), 0.0f});
    e->set_mass(cfg.mass);
    e->set_inertia();
    e->elasticity = cfg.elasticity;
    e->static_friction = cfg.static_friction;
    e->dynamic_friction = cfg.dynamic_friction;
    e->vel_damping = cfg.vel_damping;
    e->enable_ccd = cfg.ccd;
    e->collision_group = cfg.collision_group;
    scene.add_entity(e);
    e->reset();
    return e;
}

std::shared_ptr<FxEntity> add_static_box(FxScene& scene, const std::string& name,
                                         const FxVec2f& pos, const FxVec2f& size,
                                         float theta = 0.0f, float friction = 0.8f,
                                         float elasticity = 0.0f) {
    BodyCfg cfg;
    cfg.mass = 0.0f;
    cfg.static_friction = friction;
    cfg.dynamic_friction = friction * 0.85f;
    cfg.elasticity = elasticity;
    return add_box(scene, name, pos, size, theta, cfg);
}

struct RunResult {
    std::string scenario;
    uint64_t seed = 42;
    double dt = 1.0 / 60.0;
    int horizon = 0;
    int frames_executed = 0;
    double final_score = 0.0;
    std::string metric_label;
    bool higher_is_better = true;
    bool solved = false;
    uint64_t state_digest = 0;
    std::vector<int> actions;
    std::string extra_json;
};

static constexpr double kDt = 1.0 / 60.0;

// ---------------------------------------------------------------------------
// Scenario 1: rover_sprint
// 2-wheeled motorized rover crossing seeded speed bumps to x >= 16.0
// Actions: 0=coast, 1=drive+, 2=brake/rev, 3=drive+pitch_up, 4=drive+pitch_dn
// ---------------------------------------------------------------------------
RunResult run_rover_sprint(uint64_t seed, const std::vector<int>& actions_in) {
    const int horizon = 420;
    const float finish_x = 16.0f;
    SeedRng rng(seed ^ 0x1001ULL);

    FxScene scene({100, 100});
    scene.set_gravity({0.0f, -9.81f});
    scene.set_substeps(8);
    scene.set_velocity_passes(4);

    // Ground & backstop
    add_static_box(scene, "ground", {12.0f, -0.5f}, {44.0f, 1.0f}, 0.0f, 0.95f, 0.0f);
    add_static_box(scene, "back_wall", {-3.5f, 2.0f}, {1.0f, 6.0f}, 0.0f, 0.5f, 0.0f);

    // 3 seeded bumps across the sprint course
    float b1x = rng.uniform(3.6f, 4.8f);
    float b1h = rng.uniform(0.28f, 0.42f);
    float b2x = rng.uniform(8.0f, 9.4f);
    float b2h = rng.uniform(0.32f, 0.48f);
    float b3x = rng.uniform(12.2f, 13.6f);
    float b3h = rng.uniform(0.25f, 0.40f);
    add_static_box(scene, "bump1", {b1x, b1h * 0.25f}, {1.4f, b1h}, 0.08f, 0.9f, 0.05f);
    add_static_box(scene, "bump2", {b2x, b2h * 0.25f}, {1.5f, b2h}, -0.06f, 0.9f, 0.05f);
    add_static_box(scene, "bump3", {b3x, b3h * 0.25f}, {1.3f, b3h}, 0.05f, 0.9f, 0.05f);

    // Rover chassis + 2 motorized wheels (negative group = no self collision)
    BodyCfg ch_cfg{2.8f, 0.05f, 0.5f, 0.4f, 0.05f, true, -1};
    BodyCfg wh_cfg{0.7f, 0.05f, 1.15f, 1.0f, 0.02f, true, -1};
    auto chassis = add_box(scene, "chassis", {0.0f, 0.85f}, {1.8f, 0.48f}, 0.0f, ch_cfg);
    auto rear_w = add_circle(scene, "rear_wheel", {-0.65f, 0.46f}, 0.42f, wh_cfg);
    auto front_w = add_circle(scene, "front_wheel", {0.65f, 0.46f}, 0.42f, wh_cfg);

    auto j_rear = std::make_shared<FxRevoluteJoint>("j_rear", chassis, rear_w,
                                                    FxVec2f{-0.65f, 0.46f});
    auto j_front = std::make_shared<FxRevoluteJoint>("j_front", chassis, front_w,
                                                     FxVec2f{0.65f, 0.46f});
    j_rear->set_max_torque(40.0f);
    j_front->set_max_torque(40.0f);
    scene.add_joint(j_rear);
    scene.add_joint(j_front);

    std::vector<std::shared_ptr<FxEntity>> tracked{chassis, rear_w, front_w};
    BitHash bh;

    RunResult res;
    res.scenario = "rover_sprint";
    res.seed = seed;
    res.dt = kDt;
    res.horizon = horizon;
    res.metric_label = "sprint_score";
    res.higher_is_better = true;
    res.actions.resize(horizon, 0);

    bool finished = false;
    int finish_frame = horizon;
    float max_x = chassis->pose.x();
    float max_abs_theta = 0.0f;

    for (int t = 0; t < horizon; ++t) {
        int a = (t < static_cast<int>(actions_in.size())) ? actions_in[t] : 0;
        if (a < 0 || a > 4) a = 0;
        res.actions[t] = a;

        float wheel_tau = 0.0f;
        float pitch_tau = 0.0f;
        if (a == 1) {
            wheel_tau = -14.0f;
        } else if (a == 2) {
            wheel_tau = 10.0f;
        } else if (a == 3) {
            wheel_tau = -16.0f;
            pitch_tau = 8.5f;
        } else if (a == 4) {
            wheel_tau = -16.0f;
            pitch_tau = -8.5f;
        }

        rear_w->wake();
        front_w->wake();
        chassis->wake();
        rear_w->apply_torque(wheel_tau);
        front_w->apply_torque(wheel_tau);
        if (pitch_tau != 0.0f) {
            chassis->apply_torque(pitch_tau);
        }

        scene.step(kDt);
        for (const auto& e : tracked) bh.mix_entity(e);

        if (chassis->pose.x() > max_x) max_x = chassis->pose.x();
        float ath = std::fabs(chassis->pose.z());
        if (ath > max_abs_theta) max_abs_theta = ath;

        res.frames_executed = t + 1;
        if (chassis->pose.x() >= finish_x) {
            finished = true;
            finish_frame = t + 1;
            break;
        }
    }

    res.actions.resize(res.frames_executed);
    res.solved = finished;
    res.state_digest = bh.h;
    if (finished) {
        res.final_score = 1000.0 - static_cast<double>(finish_frame);
    } else {
        res.final_score = static_cast<double>(max_x);
    }

    std::ostringstream ex;
    ex << std::fixed << std::setprecision(4)
       << "{\"finished\":" << (finished ? "true" : "false")
       << ",\"finish_frame\":" << finish_frame
       << ",\"finish_x\":" << finish_x
       << ",\"final_x\":" << chassis->pose.x()
       << ",\"final_y\":" << chassis->pose.y()
       << ",\"final_theta\":" << chassis->pose.z()
       << ",\"max_x\":" << max_x
       << ",\"max_abs_theta\":" << max_abs_theta
       << ",\"bumps\":[" << b1x << "," << b2x << "," << b3x << "]"
       << "}";
    res.extra_json = ex.str();
    return res;
}

// ---------------------------------------------------------------------------
// Scenario 2: pendulum_knockdown
// Motorized revolute hammer launches a CCD ball into a 5-box target tower
// Actions: 0=coast, 1=swing_fwd, 2=wind_back, 3=boost_fwd, 4=brake
// ---------------------------------------------------------------------------
RunResult run_pendulum_knockdown(uint64_t seed, const std::vector<int>& actions_in) {
    const int horizon = 300;
    SeedRng rng(seed ^ 0x2002ULL);

    FxScene scene({100, 100});
    scene.set_gravity({0.0f, -9.81f});
    scene.set_substeps(10);
    scene.set_velocity_passes(4);

    // Main floor & elevated target platform
    float tower_x = rng.uniform(6.6f, 8.2f);
    float plat_y = rng.uniform(0.50f, 0.85f);
    add_static_box(scene, "ground", {6.0f, -0.5f}, {32.0f, 1.0f}, 0.0f, 0.7f, 0.0f);
    add_static_box(scene, "launch_ramp", {4.0f, 0.30f}, {3.6f, 0.32f}, 0.20f, 0.06f, 0.05f);
    add_static_box(scene, "platform", {tower_x, plat_y}, {3.0f, 0.35f}, 0.0f, 0.65f, 0.0f);

    // Fixed pivot + motorized hammer arm
    auto pivot = add_static_box(scene, "pivot", {0.0f, 3.6f}, {0.3f, 0.3f}, 0.0f, 0.2f, 0.0f);
    BodyCfg arm_cfg{3.5f, 0.25f, 0.2f, 0.15f, 0.05f, true, -1};
    auto arm = add_box(scene, "arm", {0.0f, 1.9f}, {0.42f, 3.4f}, 0.0f, arm_cfg);
    // Anchor pivot to top of arm
    auto joint = std::make_shared<FxRevoluteJoint>("j_hammer", pivot, arm, FxVec2f{0.0f, 3.6f},
                                                   -2.4f, 2.4f);
    joint->set_max_torque(240.0f);
    scene.add_joint(joint);
    pivot->collision_group = -1;

    // CCD projectile ball resting on floor right in hammer's swing path
    BodyCfg ball_cfg{1.4f, 0.45f, 0.10f, 0.08f, 0.02f, true, 0};
    auto ball = add_circle(scene, "ball", {0.65f, 0.45f}, 0.44f, ball_cfg);

    // 5-box target pyramid on elevated platform
    BodyCfg tgt_cfg{0.55f, 0.08f, 0.55f, 0.45f, 0.02f, false, 0};
    const float base_y = plat_y + 0.175f + 0.40f;
    std::vector<std::shared_ptr<FxEntity>> targets;
    std::vector<FxVec2f> init_pos;
    auto add_tgt = [&](const std::string& nm, float x, float y) {
        targets.push_back(add_box(scene, nm, {x, y}, {0.50f, 0.80f}, 0.0f, tgt_cfg));
        init_pos.push_back({x, y});
    };
    add_tgt("t0", tower_x - 0.58f, base_y);
    add_tgt("t1", tower_x, base_y);
    add_tgt("t2", tower_x + 0.58f, base_y);
    add_tgt("t3", tower_x - 0.29f, base_y + 0.82f);
    add_tgt("t4", tower_x + 0.29f, base_y + 0.82f);

    std::vector<std::shared_ptr<FxEntity>> tracked{arm, ball};
    for (const auto& tg : targets) tracked.push_back(tg);
    BitHash bh;

    RunResult res;
    res.scenario = "pendulum_knockdown";
    res.seed = seed;
    res.dt = kDt;
    res.horizon = horizon;
    res.metric_label = "knockdown_score";
    res.higher_is_better = true;
    res.actions.resize(horizon, 0);

    float max_ball_speed = 0.0f;
    for (int t = 0; t < horizon; ++t) {
        int a = (t < static_cast<int>(actions_in.size())) ? actions_in[t] : 0;
        if (a < 0 || a > 4) a = 0;
        res.actions[t] = a;

        float tau = 0.0f;
        if (a == 1) tau = 110.0f;
        else if (a == 2) tau = -110.0f;
        else if (a == 3) tau = 220.0f;
        else if (a == 4) tau = -45.0f * arm->velocity.z();

        if (tau != 0.0f) {
            arm->wake();
            arm->apply_torque(tau);
        }

        scene.step(kDt);
        for (const auto& e : tracked) bh.mix_entity(e);
        float sp = std::hypot(ball->velocity.x(), ball->velocity.y());
        if (sp > max_ball_speed) max_ball_speed = sp;
        res.frames_executed = t + 1;
    }

    int knocked = 0;
    double sum_disp = 0.0;
    for (size_t i = 0; i < targets.size(); ++i) {
        float dx = targets[i]->pose.x() - init_pos[i].x();
        float dy = targets[i]->pose.y() - init_pos[i].y();
        float d = std::hypot(dx, dy);
        float tilt = std::fabs(targets[i]->pose.z());
        sum_disp += std::min(6.0, static_cast<double>(d));
        if (d > 0.6f || tilt > 0.45f || targets[i]->pose.y() < plat_y) {
            knocked++;
        }
    }

    res.solved = (knocked >= 4);
    res.state_digest = bh.h;
    res.final_score = static_cast<double>(knocked) * 100.0 + sum_disp;

    std::ostringstream ex;
    ex << std::fixed << std::setprecision(4)
       << "{\"knocked_count\":" << knocked
       << ",\"total_targets\":" << targets.size()
       << ",\"sum_displacement\":" << sum_disp
       << ",\"max_ball_speed\":" << max_ball_speed
       << ",\"ball_final_x\":" << ball->pose.x()
       << ",\"ball_final_y\":" << ball->pose.y()
       << ",\"tower_x\":" << tower_x
       << ",\"plat_y\":" << plat_y
       << "}";
    res.extra_json = ex.str();
    return res;
}

// ---------------------------------------------------------------------------
// Scenario 3: ramp_jump
// Wheeled rover launches off a ramp across a gap to land upright on a bullseye
// Actions: 0=coast, 1=accel+, 2=brake/rev, 3=pitch_up, 4=pitch_dn
// ---------------------------------------------------------------------------
RunResult run_ramp_jump(uint64_t seed, const std::vector<int>& actions_in) {
    const int horizon = 360;
    SeedRng rng(seed ^ 0x3003ULL);

    FxScene scene({100, 100});
    scene.set_gravity({0.0f, -9.81f});
    scene.set_substeps(8);
    scene.set_velocity_passes(4);

    float pad_x = rng.uniform(11.6f, 13.0f);
    float pad_y = rng.uniform(0.9f, 1.4f);
    const float pad_w = 4.6f;

    // Runway + angled takeoff ramp + target landing pad + catch floor
    add_static_box(scene, "runway", {1.8f, -0.5f}, {10.0f, 1.0f}, 0.0f, 0.95f, 0.0f);
    add_static_box(scene, "ramp", {7.4f, 0.55f}, {4.0f, 0.5f}, 0.34f, 0.90f, 0.0f);
    add_static_box(scene, "landing_pad", {pad_x, pad_y}, {pad_w, 0.6f}, 0.0f, 0.95f, 0.0f);
    add_static_box(scene, "catch_floor", {10.0f, -5.0f}, {40.0f, 1.0f}, 0.0f, 0.9f, 0.0f);

    BodyCfg ch_cfg{2.6f, 0.04f, 0.55f, 0.45f, 0.04f, true, -1};
    BodyCfg wh_cfg{0.7f, 0.04f, 1.2f, 1.0f, 0.02f, true, -1};
    auto chassis = add_box(scene, "chassis", {-1.2f, 0.85f}, {1.6f, 0.42f}, 0.0f, ch_cfg);
    auto rear_w = add_circle(scene, "rear_wheel", {-1.8f, 0.44f}, 0.40f, wh_cfg);
    auto front_w = add_circle(scene, "front_wheel", {-0.6f, 0.44f}, 0.40f, wh_cfg);

    auto j_rear = std::make_shared<FxRevoluteJoint>("j_rear", chassis, rear_w,
                                                    FxVec2f{-1.8f, 0.44f});
    auto j_front = std::make_shared<FxRevoluteJoint>("j_front", chassis, front_w,
                                                     FxVec2f{-0.6f, 0.44f});
    j_rear->set_max_torque(45.0f);
    j_front->set_max_torque(45.0f);
    scene.add_joint(j_rear);
    scene.add_joint(j_front);

    std::vector<std::shared_ptr<FxEntity>> tracked{chassis, rear_w, front_w};
    BitHash bh;

    RunResult res;
    res.scenario = "ramp_jump";
    res.seed = seed;
    res.dt = kDt;
    res.horizon = horizon;
    res.metric_label = "jump_precision_score";
    res.higher_is_better = true;
    res.actions.resize(horizon, 0);

    bool landed_on_pad = false;
    float max_x = chassis->pose.x();
    float max_y = chassis->pose.y();
    float settle_x = chassis->pose.x();
    float settle_y = chassis->pose.y();
    float settle_theta = chassis->pose.z();

    for (int t = 0; t < horizon; ++t) {
        int a = (t < static_cast<int>(actions_in.size())) ? actions_in[t] : 0;
        if (a < 0 || a > 4) a = 0;
        res.actions[t] = a;

        float wheel_tau = 0.0f;
        float pitch_tau = 0.0f;
        if (a == 1) wheel_tau = -18.5f;
        else if (a == 2) wheel_tau = 12.0f;
        else if (a == 3) pitch_tau = 13.0f;
        else if (a == 4) pitch_tau = -13.0f;

        if (wheel_tau != 0.0f || pitch_tau != 0.0f) {
            rear_w->wake();
            front_w->wake();
            chassis->wake();
        }
        rear_w->apply_torque(wheel_tau);
        front_w->apply_torque(wheel_tau);
        if (pitch_tau != 0.0f) chassis->apply_torque(pitch_tau);

        scene.step(kDt);
        for (const auto& e : tracked) bh.mix_entity(e);

        if (chassis->pose.x() > max_x) max_x = chassis->pose.x();
        if (chassis->pose.y() > max_y) max_y = chassis->pose.y();
        res.frames_executed = t + 1;
    }

    settle_x = chassis->pose.x();
    settle_y = chassis->pose.y();
    settle_theta = chassis->pose.z();

    float dist_to_bullseye = std::fabs(settle_x - pad_x);
    bool on_pad_x = (dist_to_bullseye <= pad_w * 0.5f);
    bool on_pad_y = (settle_y >= pad_y + 0.1f && settle_y <= pad_y + 2.2f);
    landed_on_pad = on_pad_x && on_pad_y;

    double score = 0.0;
    if (landed_on_pad) {
        double precision = std::max(0.0, 100.0 - 30.0 * static_cast<double>(dist_to_bullseye));
        double upright = (std::fabs(settle_theta) < 0.45f) ? 30.0 : 0.0;
        score = 100.0 + precision + upright;
    } else {
        score = std::max(0.0, static_cast<double>(std::min(max_x, pad_x)));
    }

    res.solved = landed_on_pad && (std::fabs(settle_theta) < 0.65f);
    res.state_digest = bh.h;
    res.final_score = score;

    std::ostringstream ex;
    ex << std::fixed << std::setprecision(4)
       << "{\"landed_on_pad\":" << (landed_on_pad ? "true" : "false")
       << ",\"target_x\":" << pad_x
       << ",\"pad_y\":" << pad_y
       << ",\"pad_width\":" << pad_w
       << ",\"settle_x\":" << settle_x
       << ",\"settle_y\":" << settle_y
       << ",\"settle_theta\":" << settle_theta
       << ",\"dist_to_bullseye\":" << dist_to_bullseye
       << ",\"max_x\":" << max_x
       << ",\"max_y\":" << max_y
       << "}";
    res.extra_json = ex.str();
    return res;
}

std::vector<int> parse_actions(const std::string& s) {
    std::vector<int> out;
    for (char c : s) {
        if (c >= '0' && c <= '9') out.push_back(c - '0');
    }
    return out;
}

void print_result_json(const RunResult& r) {
    std::cout << "{\n";
    std::cout << "  \"scenario\": \"" << r.scenario << "\",\n";
    std::cout << "  \"seed\": " << r.seed << ",\n";
    std::cout << "  \"tick_rate_hz\": 60,\n";
    std::cout << "  \"horizon\": " << r.horizon << ",\n";
    std::cout << "  \"frames_or_moves\": " << r.frames_executed << ",\n";
    std::cout << std::fixed << std::setprecision(6);
    std::cout << "  \"final_score\": " << r.final_score << ",\n";
    std::cout << "  \"metric_label\": \"" << r.metric_label << "\",\n";
    std::cout << "  \"higher_is_better\": " << (r.higher_is_better ? "true" : "false") << ",\n";
    std::cout << "  \"solved\": " << (r.solved ? "true" : "false") << ",\n";
    std::cout << "  \"state_digest_u64\": \"" << r.state_digest << "\",\n";
    std::cout << "  \"actions\": [";
    for (size_t i = 0; i < r.actions.size(); ++i) {
        if (i) std::cout << ",";
        std::cout << r.actions[i];
    }
    std::cout << "],\n";
    std::cout << "  \"extra\": " << r.extra_json << "\n";
    std::cout << "}\n";
}

} // namespace

int main(int argc, char** argv) {
    std::string scenario = "rover_sprint";
    uint64_t seed = 42;
    std::string actions_str;
    std::string actions_file;

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--scenario" && i + 1 < argc) scenario = argv[++i];
        else if (arg == "--seed" && i + 1 < argc) seed = std::stoull(argv[++i]);
        else if (arg == "--actions" && i + 1 < argc) actions_str = argv[++i];
        else if (arg == "--actions-file" && i + 1 < argc) actions_file = argv[++i];
    }

    if (!actions_file.empty()) {
        std::ifstream ifs(actions_file);
        std::stringstream buf;
        buf << ifs.rdbuf();
        actions_str = buf.str();
    }

    std::vector<int> actions = parse_actions(actions_str);
    RunResult res;
    if (scenario == "rover_sprint") res = run_rover_sprint(seed, actions);
    else if (scenario == "pendulum_knockdown") res = run_pendulum_knockdown(seed, actions);
    else if (scenario == "ramp_jump") res = run_ramp_jump(seed, actions);
    else {
        std::cerr << "Unknown scenario: " << scenario << "\n";
        return 1;
    }

    print_result_json(res);
    return 0;
}
