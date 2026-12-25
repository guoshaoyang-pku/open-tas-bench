#include "pebble_blaster/core.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <numbers>
#include <sstream>
#include <string>
#include <vector>

using namespace pebble_blaster;

namespace {

constexpr float kStep = 1.0F / 120.0F;
constexpr float kPi = std::numbers::pi_v<float>;
constexpr float kTwoPi = 2.0F * kPi;
constexpr float kShipRadius = 11.0F;
constexpr float kBulletRadius = 2.0F;
constexpr float kSaucerRadius = 22.0F;
constexpr float kBulletSpeed = 600.0F;
constexpr float kBulletLife = 1.1F;
constexpr float kBulletSpawnOffset = 19.0F;
constexpr float kTurnRate = 4.2F;

float normalizeAngle(float a) {
    while (a > kPi) a -= kTwoPi;
    while (a < -kPi) a += kTwoPi;
    return a;
}

Vec2 shortestDelta(Vec2 from, Vec2 to, Vec2 bounds) {
    Vec2 d = to - from;
    if (d.x > bounds.x * 0.5F) d.x -= bounds.x;
    if (d.x < -bounds.x * 0.5F) d.x += bounds.x;
    if (d.y > bounds.y * 0.5F) d.y -= bounds.y;
    if (d.y < -bounds.y * 0.5F) d.y += bounds.y;
    return d;
}

std::string encodeInput(Input in) {
    std::string s;
    if (in.left) s.push_back('L');
    if (in.right) s.push_back('R');
    if (in.thrust) s.push_back('T');
    if (in.fire) s.push_back('F');
    if (s.empty()) s.push_back('N');
    return s;
}

Input decodeInput(const std::string &s) {
    Input in{};
    for (char c : s) {
        if (c == 'L') in.left = true;
        else if (c == 'R') in.right = true;
        else if (c == 'T') in.thrust = true;
        else if (c == 'F') in.fire = true;
    }
    return in;
}

uint64_t fnvMixFloat(uint64_t h, float v) {
    uint32_t bits = 0;
    std::memcpy(&bits, &v, sizeof(bits));
    h ^= bits;
    h *= 1099511628211ULL;
    return h;
}

uint64_t fnvMixU64(uint64_t h, uint64_t v) {
    h ^= v;
    h *= 1099511628211ULL;
    return h;
}

// Deterministic digest of authoritative gameplay state (excluding cosmetic particles).
std::string worldDigestHex(const World &w) {
    uint64_t h = 1469598103934665603ULL;
    h = fnvMixU64(h, static_cast<uint64_t>(w.phase));
    h = fnvMixU64(h, static_cast<uint64_t>(w.score));
    h = fnvMixU64(h, static_cast<uint64_t>(w.lives));
    h = fnvMixU64(h, static_cast<uint64_t>(w.wave));
    h = fnvMixU64(h, static_cast<uint64_t>(w.nextExtraLife));
    h = fnvMixFloat(h, w.fireTimer);
    h = fnvMixFloat(h, w.waveTimer);
    h = fnvMixFloat(h, w.saucerTimer);
    h = fnvMixFloat(h, w.elapsed);
    h = fnvMixFloat(h, w.ship.position.x);
    h = fnvMixFloat(h, w.ship.position.y);
    h = fnvMixFloat(h, w.ship.velocity.x);
    h = fnvMixFloat(h, w.ship.velocity.y);
    h = fnvMixFloat(h, w.ship.angle);
    h = fnvMixFloat(h, w.ship.protection);
    h = fnvMixU64(h, w.rocks.size());
    for (const auto &r : w.rocks) {
        h = fnvMixFloat(h, r.position.x);
        h = fnvMixFloat(h, r.position.y);
        h = fnvMixFloat(h, r.velocity.x);
        h = fnvMixFloat(h, r.velocity.y);
        h = fnvMixU64(h, static_cast<uint64_t>(r.size));
        h = fnvMixFloat(h, r.angle);
        h = fnvMixFloat(h, r.spin);
        h = fnvMixU64(h, r.shape);
    }
    h = fnvMixU64(h, w.bullets.size());
    for (const auto &b : w.bullets) {
        h = fnvMixFloat(h, b.position.x);
        h = fnvMixFloat(h, b.position.y);
        h = fnvMixFloat(h, b.velocity.x);
        h = fnvMixFloat(h, b.velocity.y);
        h = fnvMixFloat(h, b.lifetime);
        h = fnvMixU64(h, b.hostile ? 1ULL : 0ULL);
    }
    h = fnvMixU64(h, w.saucer.has_value() ? 1ULL : 0ULL);
    if (w.saucer) {
        h = fnvMixFloat(h, w.saucer->position.x);
        h = fnvMixFloat(h, w.saucer->position.y);
        h = fnvMixFloat(h, w.saucer->velocity.x);
        h = fnvMixFloat(h, w.saucer->velocity.y);
        h = fnvMixFloat(h, w.saucer->lifetime);
        h = fnvMixFloat(h, w.saucer->shotTimer);
        h = fnvMixFloat(h, w.saucer->oscillationTime);
        h = fnvMixFloat(h, w.saucer->oscillationPhase);
    }
    std::ostringstream oss;
    oss << std::hex << std::setfill('0') << std::setw(16) << h;
    return oss.str();
}

struct Params {
    float fireTol = 0.085F;
    float wAngle = 2.4F;
    float wTime = 1.6F;
    float wSizeLarge = -0.35F;
    float wSizeMedium = -0.15F;
    float wSizeSmall = 0.0F;
    float wSaucerBonus = -4.0F;
    float wThreatBonus = 2.0F;
    float dangerMargin = 28.0F;
    int evadeHorizon = 60;
    float evadeTrigger = 14.0F;
    bool suppressOverkill = true;
    bool centerBetweenWaves = true;
    bool leadOpportunity = true;
};

struct Intercept {
    bool valid{};
    float aimAngle{};
    float flightTime{};
    float angleError{};
    float dist{};
};

Intercept solveIntercept(const Ship &ship, Vec2 targetPos, Vec2 targetVel,
                         Vec2 bounds, float maxFlightTime = kBulletLife) {
    Intercept best{};
    float bestTime = std::numeric_limits<float>::infinity();
    const Vec2 relVel = targetVel - ship.velocity;

    for (int ox = -1; ox <= 1; ++ox) {
        for (int oy = -1; oy <= 1; ++oy) {
            Vec2 d = (targetPos + Vec2{ox * bounds.x, oy * bounds.y}) - ship.position;
            const float dLen = std::sqrt(lengthSquared(d));
            const float effOff = std::min(kBulletSpawnOffset, dLen * 0.5F);
            const float a = lengthSquared(relVel) - kBulletSpeed * kBulletSpeed;
            const float b = 2.0F * (d.x * relVel.x + d.y * relVel.y - effOff * kBulletSpeed);
            const float c = lengthSquared(d) - effOff * effOff;

            auto tryTime = [&](float t) {
                if (t <= 0.005F || t > maxFlightTime || !std::isfinite(t)) return;
                if (t >= bestTime) return;
                Vec2 aimVec = d + relVel * t;
                float len = std::sqrt(lengthSquared(aimVec));
                if (len < 1e-4F) return;
                float angle = std::atan2(aimVec.y, aimVec.x);
                best.valid = true;
                best.aimAngle = angle;
                best.flightTime = t;
                best.angleError = std::fabs(normalizeAngle(angle - ship.angle));
                best.dist = dLen;
                bestTime = t;
            };

            if (std::fabs(a) < 1e-3F) {
                if (std::fabs(b) > 1e-4F) tryTime(-c / b);
            } else {
                const float disc = b * b - 4.0F * a * c;
                if (disc >= 0.0F) {
                    const float s = std::sqrt(disc);
                    tryTime((-b - s) / (2.0F * a));
                    tryTime((-b + s) / (2.0F * a));
                }
            }
        }
    }
    return best;
}

bool isRockDoomed(const World &w, std::size_t rockIdx, Vec2 bounds) {
    const auto &rock = w.rocks[rockIdx];
    const float r = radius(rock.size) + kBulletRadius - 1.5F;
    const float r2 = r * r;
    for (const auto &bul : w.bullets) {
        if (bul.hostile) continue;
        Vec2 dp = shortestDelta(rock.position, bul.position, bounds);
        Vec2 dv = bul.velocity - rock.velocity;
        float dv2 = lengthSquared(dv);
        float t = 0.0F;
        if (dv2 > 1e-4F) t = -(dp.x * dv.x + dp.y * dv.y) / dv2;
        if (t < 0.0F) t = 0.0F;
        if (t > bul.lifetime) continue;
        Vec2 miss = dp + dv * t;
        if (lengthSquared(miss) <= r2) return true;
    }
    return false;
}

Input decideBaseline(const Game &game) {
    const World &w = game.world();
    const Vec2 bounds = game.bounds();
    Input in{};
    if (w.rocks.empty()) return in;

    float bestD2 = std::numeric_limits<float>::infinity();
    Vec2 bestDelta{};
    for (const auto &r : w.rocks) {
        Vec2 d = shortestDelta(w.ship.position, r.position, bounds);
        float d2 = lengthSquared(d);
        if (d2 < bestD2) {
            bestD2 = d2;
            bestDelta = d;
        }
    }
    const float desired = std::atan2(bestDelta.y, bestDelta.x);
    const float err = normalizeAngle(desired - w.ship.angle);
    if (err > 0.04F) in.right = true;
    else if (err < -0.04F) in.left = true;
    if (std::fabs(err) < 0.25F) in.fire = true;
    return in;
}

struct RolloutScore {
    int livesLost{};
    float minClearance{1e9F};
    int scoreGain{};
};

RolloutScore simulateCandidate(const Game &game, uint32_t seed, Input action, int ticks) {
    World copyW = game.world();
    copyW.particles.clear();
    Game sim(copyW, seed, game.bounds());
    const int startLives = sim.world().lives;
    const int startScore = sim.world().score;
    RolloutScore rs{};
    for (int t = 0; t < ticks; ++t) {
        sim.update(kStep, action);
        const auto &sw = sim.world();
        if (sw.lives < startLives) {
            rs.livesLost = startLives - sw.lives;
            break;
        }
        if (sw.phase != Phase::playing) {
            rs.livesLost = 1;
            break;
        }
        if (sw.ship.protection <= 0.0F) {
            for (const auto &r : sw.rocks) {
                Vec2 d = shortestDelta(sw.ship.position, r.position, sim.bounds());
                float dist = std::sqrt(lengthSquared(d)) - radius(r.size) - kShipRadius;
                if (dist < rs.minClearance) rs.minClearance = dist;
            }
            for (const auto &b : sw.bullets) {
                if (!b.hostile) continue;
                Vec2 d = shortestDelta(sw.ship.position, b.position, sim.bounds());
                float dist = std::sqrt(lengthSquared(d)) - kBulletRadius - kShipRadius;
                if (dist < rs.minClearance) rs.minClearance = dist;
            }
            if (sw.saucer) {
                Vec2 d = shortestDelta(sw.ship.position, sw.saucer->position, sim.bounds());
                float dist = std::sqrt(lengthSquared(d)) - kSaucerRadius - kShipRadius;
                if (dist < rs.minClearance) rs.minClearance = dist;
            }
        }
    }
    rs.scoreGain = sim.world().score - startScore;
    return rs;
}

Input decideTas(const Game &game, uint32_t seed, const Params &p) {
    const World &w = game.world();
    const Vec2 bounds = game.bounds();
    Input in{};

    if (w.rocks.empty() && !w.saucer) {
        if (p.centerBetweenWaves) {
            Vec2 toCenter = shortestDelta(w.ship.position, bounds * 0.5F, bounds);
            Vec2 desiredVel = toCenter * 0.65F;
            Vec2 accel = desiredVel - w.ship.velocity;
            float accelLen = std::sqrt(lengthSquared(accel));
            if (accelLen > 12.0F) {
                float desired = std::atan2(accel.y, accel.x);
                float err = normalizeAngle(desired - w.ship.angle);
                if (err > 0.04F) in.right = true;
                else if (err < -0.04F) in.left = true;
                if (std::fabs(err) < 0.45F) in.thrust = true;
            }
        }
        return in;
    }

    float bestCost = std::numeric_limits<float>::infinity();
    Intercept bestIc{};
    float bestSize = 0.0F;
    bool hasTarget = false;

    auto considerRock = [&](std::size_t idx, bool ignoreDoomed) {
        const auto &r = w.rocks[idx];
        if (ignoreDoomed && p.suppressOverkill && isRockDoomed(w, idx, bounds)) return;
        Intercept ic = solveIntercept(w.ship, r.position, r.velocity, bounds, kBulletLife);
        if (!ic.valid) return;

        const float turnTime = ic.angleError / kTurnRate;
        Vec2 dp = shortestDelta(w.ship.position, r.position, bounds);
        Vec2 dv = r.velocity - w.ship.velocity;
        float dv2 = lengthSquared(dv);
        float ttc = 10.0F;
        if (dv2 > 1e-4F) {
            float tc = std::clamp(-(dp.x * dv.x + dp.y * dv.y) / dv2, 0.0F, 2.0F);
            float dist = std::sqrt(lengthSquared(dp + dv * tc)) - radius(r.size) - kShipRadius;
            if (dist < p.dangerMargin + 25.0F) ttc = tc;
        }
        float sizeW = (r.size == RockSize::large) ? p.wSizeLarge
                    : (r.size == RockSize::medium) ? p.wSizeMedium
                    : p.wSizeSmall;
        float cost = p.wAngle * turnTime + p.wTime * ic.flightTime + sizeW;
        if (ttc < 1.8F) {
            cost -= p.wThreatBonus / (ttc + 0.15F);
        }
        if (cost < bestCost) {
            bestCost = cost;
            bestIc = ic;
            bestSize = radius(r.size);
            hasTarget = true;
        }
    };

    if (w.saucer) {
        Intercept ic = solveIntercept(w.ship, w.saucer->position, w.saucer->velocity, bounds, kBulletLife);
        if (ic.valid) {
            const float turnTime = ic.angleError / kTurnRate;
            float cost = p.wAngle * turnTime + p.wTime * ic.flightTime + p.wSaucerBonus;
            if (cost < bestCost) {
                bestCost = cost;
                bestIc = ic;
                bestSize = kSaucerRadius;
                hasTarget = true;
            }
        }
    }

    for (std::size_t i = 0; i < w.rocks.size(); ++i) considerRock(i, true);
    if (!hasTarget) {
        for (std::size_t i = 0; i < w.rocks.size(); ++i) considerRock(i, false);
    }

    if (hasTarget) {
        const float err = normalizeAngle(bestIc.aimAngle - w.ship.angle);
        if (err > 0.02F) in.right = true;
        else if (err < -0.02F) in.left = true;
        const float hitHalfAngle = std::atan2(std::max(6.0F, bestSize - 2.0F), std::max(20.0F, bestIc.dist));
        const float tol = std::min(std::max(p.fireTol, hitHalfAngle * 0.85F), 0.22F);
        if (std::fabs(err) <= tol) in.fire = true;
    }

    if (p.leadOpportunity && !in.fire && w.fireTimer == 0.0F) {
        const Vec2 fwd = direction(w.ship.angle);
        for (const auto &r : w.rocks) {
            Vec2 dp = shortestDelta(w.ship.position, r.position, bounds);
            Vec2 dv = r.velocity - w.ship.velocity;
            float proj = dp.x * fwd.x + dp.y * fwd.y;
            if (proj > 0.0F && proj < 460.0F) {
                float t = proj / kBulletSpeed;
                Vec2 rel = dp + dv * t - fwd * (kBulletSpawnOffset + proj);
                if (lengthSquared(rel) < (radius(r.size) - 2.0F) * (radius(r.size) - 2.0F)) {
                    in.fire = true;
                    break;
                }
            }
        }
    }

    RolloutScore pref = simulateCandidate(game, seed, in, p.evadeHorizon);
    const bool needEvade = (pref.livesLost > 0) || (pref.minClearance < p.evadeTrigger);

    if (needEvade) {
        Input bestAction = in;
        float bestEvadeScore = -1e18F;
        for (int turn = -1; turn <= 1; ++turn) {
            for (int th = 0; th <= 1; ++th) {
                Input cand{};
                if (turn < 0) cand.left = true;
                else if (turn > 0) cand.right = true;
                cand.thrust = (th == 1);
                cand.fire = in.fire;
                RolloutScore rs = simulateCandidate(game, seed, cand, p.evadeHorizon);
                float s = -100000.0F * rs.livesLost + rs.minClearance * 10.0F + rs.scoreGain * 0.1F;
                if (turn == (in.right ? 1 : (in.left ? -1 : 0))) s += 2.0F;
                if (cand.thrust && rs.livesLost == 0) s += 0.5F;
                if (s > bestEvadeScore) {
                    bestEvadeScore = s;
                    bestAction = cand;
                }
            }
        }
        return bestAction;
    }

    return in;
}

} // namespace

int main(int argc, char **argv) {
    std::string mode = "tas";
    std::string dumpPath;
    std::string replayPath;
    uint32_t seed = 42;
    int maxFrames = 7200;
    Params p{};

    for (int i = 1; i < argc; ++i) {
        std::string a = argv[i];
        auto needVal = [&]() -> std::string {
            if (i + 1 >= argc) {
                std::cerr << "Missing value for " << a << "\n";
                std::exit(2);
            }
            return argv[++i];
        };
        if (a == "--mode") mode = needVal();
        else if (a == "--seed") seed = static_cast<uint32_t>(std::stoul(needVal()));
        else if (a == "--max-frames") maxFrames = std::stoi(needVal());
        else if (a == "--dump-actions") dumpPath = needVal();
        else if (a == "--replay") replayPath = needVal();
        else if (a == "--fire-tol") p.fireTol = std::stof(needVal());
        else if (a == "--w-angle") p.wAngle = std::stof(needVal());
        else if (a == "--w-time") p.wTime = std::stof(needVal());
        else if (a == "--w-large") p.wSizeLarge = std::stof(needVal());
        else if (a == "--w-medium") p.wSizeMedium = std::stof(needVal());
        else if (a == "--w-small") p.wSizeSmall = std::stof(needVal());
        else if (a == "--w-saucer") p.wSaucerBonus = std::stof(needVal());
        else if (a == "--w-threat") p.wThreatBonus = std::stof(needVal());
        else if (a == "--evade-horizon") p.evadeHorizon = std::stoi(needVal());
        else if (a == "--evade-trigger") p.evadeTrigger = std::stof(needVal());
        else if (a == "--no-suppress") p.suppressOverkill = false;
        else if (a == "--no-center") p.centerBetweenWaves = false;
        else if (a == "--no-lead-opp") p.leadOpportunity = false;
        else {
            std::cerr << "Unknown flag: " << a << "\n";
            return 2;
        }
    }

    std::vector<std::string> replayActions;
    if (!replayPath.empty()) {
        std::ifstream ifs(replayPath);
        if (!ifs) {
            std::cerr << "Failed to open replay file: " << replayPath << "\n";
            return 2;
        }
        std::string line;
        while (std::getline(ifs, line)) {
            while (!line.empty() && (line.back() == '\r' || line.back() == '\n' || line.back() == ' '))
                line.pop_back();
            if (!line.empty()) replayActions.push_back(line);
        }
        maxFrames = static_cast<int>(replayActions.size());
    }

    Game game(seed);
    std::vector<std::string> actions;
    actions.reserve(static_cast<std::size_t>(maxFrames));

    int deaths = 0;
    int prevLives = game.world().lives;
    int maxWaveReached = game.world().wave;
    int wavesCleared = 0;
    int prevWave = game.world().wave;
    int shotsFired = 0;
    int framesPlayed = 0;
    int firstWave1ClearFrame = -1;
    int firstWave2ClearFrame = -1;
    int firstWave3ClearFrame = -1;

    for (int f = 0; f < maxFrames; ++f) {
        if (game.world().phase != Phase::playing) break;

        Input in{};
        if (!replayPath.empty()) {
            in = decodeInput(replayActions[static_cast<std::size_t>(f)]);
        } else if (mode == "baseline") {
            in = decideBaseline(game);
        } else if (mode == "tas") {
            in = decideTas(game, seed, p);
        } else {
            std::cerr << "Unknown mode: " << mode << "\n";
            return 2;
        }

        const bool couldFire = (game.world().fireTimer == 0.0F);
        game.update(kStep, in);
        actions.push_back(encodeInput(in));
        ++framesPlayed;

        const World &w = game.world();
        if (couldFire && w.fireTimer > 0.0F) ++shotsFired;
        if (w.lives < prevLives) deaths += (prevLives - w.lives);
        prevLives = w.lives;
        if (w.wave > prevWave) {
            if (prevWave == 1 && firstWave1ClearFrame < 0) firstWave1ClearFrame = framesPlayed;
            if (prevWave == 2 && firstWave2ClearFrame < 0) firstWave2ClearFrame = framesPlayed;
            if (prevWave == 3 && firstWave3ClearFrame < 0) firstWave3ClearFrame = framesPlayed;
            wavesCleared += (w.wave - prevWave);
            prevWave = w.wave;
        }
        if (w.wave > maxWaveReached) maxWaveReached = w.wave;
    }

    if (!dumpPath.empty()) {
        std::ofstream ofs(dumpPath);
        for (const auto &s : actions) ofs << s << '\n';
    }

    const World &w = game.world();
    std::cout << "{\"seed\":" << seed
              << ",\"mode\":\"" << (replayPath.empty() ? mode : "replay") << "\""
              << ",\"max_frames\":" << maxFrames
              << ",\"frames_played\":" << framesPlayed
              << ",\"final_score\":" << w.score
              << ",\"wave\":" << w.wave
              << ",\"waves_cleared\":" << wavesCleared
              << ",\"max_wave_reached\":" << maxWaveReached
              << ",\"first_wave1_clear_frame\":" << firstWave1ClearFrame
              << ",\"first_wave2_clear_frame\":" << firstWave2ClearFrame
              << ",\"first_wave3_clear_frame\":" << firstWave3ClearFrame
              << ",\"lives\":" << w.lives
              << ",\"deaths\":" << deaths
              << ",\"rocks_remaining\":" << w.rocks.size()
              << ",\"saucer_active\":" << (w.saucer ? "true" : "false")
              << ",\"shots_fired\":" << shotsFired
              << ",\"elapsed_s\":" << std::fixed << std::setprecision(6) << w.elapsed
              << ",\"game_over\":" << (w.phase == Phase::gameOver ? "true" : "false")
              << ",\"world_hex\":\"" << worldDigestHex(w) << "\""
              << "}\n";
    return 0;
}
