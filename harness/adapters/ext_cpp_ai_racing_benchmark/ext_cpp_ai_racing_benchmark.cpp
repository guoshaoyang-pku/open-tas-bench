#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <sstream>
#include <string>
#include <vector>

#include "core/Track.h"
#include "core/VehiclePhysics.h"

namespace {

// 5-bit binary keyboard action encoding (120 Hz fixed step)
// bit 0: W (throttle)
// bit 1: S (brake / reverse)
// bit 2: A (steer left)
// bit 3: D (steer right)
// bit 4: Space (handbrake)
inline cv::VehicleControls decodeAction(uint8_t mask) {
    cv::VehicleControls c{};
    c.keyW = (mask & 1u) != 0;
    c.keyS = (mask & 2u) != 0;
    c.keyA = (mask & 4u) != 0;
    c.keyD = (mask & 8u) != 0;
    c.keyHandbrake = (mask & 16u) != 0;
    return c;
}

inline uint8_t encodeAction(const cv::VehicleControls& c) {
    uint8_t m = 0;
    if (c.keyW) m |= 1u;
    if (c.keyS) m |= 2u;
    if (c.keyA) m |= 4u;
    if (c.keyD) m |= 8u;
    if (c.keyHandbrake) m |= 16u;
    return m;
}

// Minimal self-contained SHA-256 (FIPS 180-4)
struct Sha256 {
    uint32_t h[8] = {
        0x6a09e667u, 0xbb67ae85u, 0x3c6ef372u, 0xa54ff53au,
        0x510e527fu, 0x9b05688cu, 0x1f83d9abu, 0x5be0cd19u
    };
    uint8_t buf[64]{};
    size_t bufLen = 0;
    uint64_t bitLen = 0;

    static inline uint32_t rotr(uint32_t x, uint32_t n) { return (x >> n) | (x << (32 - n)); }

    void compress(const uint8_t* p) {
        static constexpr uint32_t k[64] = {
            0x428a2f98u,0x71374491u,0xb5c0fbcfu,0xe9b5dba5u,0x3956c25bu,0x59f111f1u,0x923f82a4u,0xab1c5ed5u,
            0xd807aa98u,0x12835b01u,0x243185beu,0x550c7dc3u,0x72be5d74u,0x80deb1feu,0x9bdc06a7u,0xc19bf174u,
            0xe49b69c1u,0xefbe4786u,0x0fc19dc6u,0x240ca1ccu,0x2de92c6fu,0x4a7484aau,0x5cb0a9dcu,0x76f988dau,
            0x983e5152u,0xa831c66du,0xb00327c8u,0xbf597fc7u,0xc6e00bf3u,0xd5a79147u,0x06ca6351u,0x14292967u,
            0x27b70a85u,0x2e1b2138u,0x4d2c6dfcu,0x53380d13u,0x650a7354u,0x766a0abbu,0x81c2c92eu,0x92722c85u,
            0xa2bfe8a1u,0xa81a664bu,0xc24b8b70u,0xc76c51a3u,0xd192e819u,0xd6990624u,0xf40e3585u,0x106aa070u,
            0x19a4c116u,0x1e376c08u,0x2748774cu,0x34b0bcb5u,0x391c0cb3u,0x4ed8aa4au,0x5b9cca4fu,0x682e6ff3u,
            0x748f82eeu,0x78a5636fu,0x84c87814u,0x8cc70208u,0x90befffau,0xa4506cebu,0xbef9a3f7u,0xc67178f2u
        };
        uint32_t w[64];
        for (int i = 0; i < 16; ++i) {
            w[i] = (uint32_t(p[i*4]) << 24) | (uint32_t(p[i*4+1]) << 16) |
                   (uint32_t(p[i*4+2]) << 8) | uint32_t(p[i*4+3]);
        }
        for (int i = 16; i < 64; ++i) {
            uint32_t s0 = rotr(w[i-15], 7) ^ rotr(w[i-15], 18) ^ (w[i-15] >> 3);
            uint32_t s1 = rotr(w[i-2], 17) ^ rotr(w[i-2], 19) ^ (w[i-2] >> 10);
            w[i] = w[i-16] + s0 + w[i-7] + s1;
        }
        uint32_t a=h[0], b=h[1], c=h[2], d=h[3], e=h[4], f=h[5], g=h[6], hh=h[7];
        for (int i = 0; i < 64; ++i) {
            uint32_t S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            uint32_t ch = (e & f) ^ ((~e) & g);
            uint32_t t1 = hh + S1 + ch + k[i] + w[i];
            uint32_t S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
            uint32_t t2 = S0 + maj;
            hh = g; g = f; f = e; e = d + t1;
            d = c; c = b; b = a; a = t1 + t2;
        }
        h[0]+=a; h[1]+=b; h[2]+=c; h[3]+=d; h[4]+=e; h[5]+=f; h[6]+=g; h[7]+=hh;
    }

    void update(const void* data, size_t len) {
        const uint8_t* p = static_cast<const uint8_t*>(data);
        bitLen += uint64_t(len) * 8ull;
        while (len > 0) {
            size_t take = std::min(len, size_t(64) - bufLen);
            std::memcpy(buf + bufLen, p, take);
            bufLen += take; p += take; len -= take;
            if (bufLen == 64) { compress(buf); bufLen = 0; }
        }
    }

    void updateFloat(float v) {
        uint32_t bits = 0;
        std::memcpy(&bits, &v, sizeof(bits));
        update(&bits, sizeof(bits));
    }

    std::string hexDigest() {
        uint8_t pad[64]{};
        pad[0] = 0x80;
        size_t padLen = (bufLen < 56) ? (56 - bufLen) : (120 - bufLen);
        uint64_t bits = bitLen;
        update(pad, padLen);
        uint8_t lenBytes[8];
        for (int i = 0; i < 8; ++i) lenBytes[7 - i] = static_cast<uint8_t>((bits >> (i * 8)) & 0xFFu);
        std::memcpy(buf + bufLen, lenBytes, 8);
        bufLen += 8;
        compress(buf);
        bufLen = 0;
        std::ostringstream oss;
        oss << std::hex << std::setfill('0');
        for (int i = 0; i < 8; ++i) oss << std::setw(8) << h[i];
        return oss.str();
    }
};

struct Rng {
    uint64_t s;
    explicit Rng(uint64_t seed) : s(seed ? seed : 0x9e3779b97f4a7c15ULL) {}
    uint64_t nextU64() {
        uint64_t x = s;
        x ^= x << 13; x ^= x >> 7; x ^= x << 17;
        return s = x;
    }
    double next01() { return (nextU64() >> 11) * (1.0 / 9007199254740992.0); }
    double uniform(double lo, double hi) { return lo + (hi - lo) * next01(); }
};

struct RunMetrics {
    bool finished = false;
    int targetLaps = 1;
    int lapsCompleted = 0;
    uint32_t gatesPassed = 0;
    uint32_t totalGatesNeeded = 0;
    uint64_t finishTick = 0;
    uint64_t totalTicks = 0;
    double finishTimeS = 0.0;
    double lapTimesS[2] = {0.0, 0.0};
    int wallCollisions = 0;
    int offTrackTicks = 0;
    int wrongWayTicks = 0;
    float maxAbsLatM = 0.0f;
    float maxSpeedMps = 0.0f;
    float avgSpeedMps = 0.0f;
    float finalProgressM = 0.0f;
    uint64_t stateDigestU64 = 0;
    std::string determinismHash;
    std::string actionsSha256;
    std::vector<uint8_t> actions;
};

static inline void fnvMix(uint64_t& h, uint64_t v) {
    h ^= v;
    h *= 1099511628211ULL;
}

static inline void fnvMixFloat(uint64_t& h, float v) {
    uint32_t b = 0; std::memcpy(&b, &v, sizeof(b));
    fnvMix(h, b);
}

static constexpr int kNumSectors = 16;

struct ControllerParams {
    float aLatDry = 6.2f;
    float aLatWet = 4.6f;
    float brakeDecelDry = 7.5f;
    float brakeDecelWet = 5.4f;
    float maxAccel = 6.0f;
    float racingLineGain = 0.0f;
    float lineWidthFrac = 0.65f;
    float lookaheadBase = 9.0f;
    float lookaheadSpeed = 0.42f;
    float steerDeadband = 0.035f;
    float steerYawDamp = 0.14f;
    float brakeMargin = 1.0f;
    float throttleMargin = -0.5f;
    float handbrakeCurv = 0.99f;
    float steerSpeedScale = 1.0f;
    std::array<float, kNumSectors> sectorSpeedMult;
    std::array<float, kNumSectors> sectorLineBias;

    ControllerParams() {
        sectorSpeedMult.fill(1.0f);
        sectorLineBias.fill(0.0f);
    }
};

struct PrecomputedPlan {
    std::vector<float> targetSpeed;
    std::vector<float> targetOffsetFrac;
};

PrecomputedPlan buildPlan(const cv::Track& track, const ControllerParams& p) {
    const auto& smps = track.samples();
    const size_t n = smps.size();
    PrecomputedPlan plan;
    plan.targetSpeed.assign(n, 67.0f);
    plan.targetOffsetFrac.assign(n, 0.0f);

    const float totalLen = track.totalLength();
    const float ds = (n > 0) ? (totalLen / static_cast<float>(n)) : 2.0f;

    std::vector<float> rawOff(n, 0.0f);
    for (size_t i = 0; i < n; ++i) {
        int sec = std::clamp(static_cast<int>(smps[i].s / totalLen * kNumSectors), 0, kNumSectors - 1);
        float off = smps[i].racingOffset * p.racingLineGain + p.sectorLineBias[sec];
        rawOff[i] = std::clamp(off, -p.lineWidthFrac, p.lineWidthFrac);
    }
    for (int pass = 0; pass < 3; ++pass) {
        std::vector<float> tmp(n, 0.0f);
        for (size_t i = 0; i < n; ++i) {
            tmp[i] = 0.25f * rawOff[(i + n - 1) % n] + 0.50f * rawOff[i] + 0.25f * rawOff[(i + 1) % n];
        }
        rawOff.swap(tmp);
    }
    plan.targetOffsetFrac = rawOff;

    std::vector<float> effCurv(n, 0.0f);
    if (p.racingLineGain > 0.01f) {
        const int step = 4;
        for (size_t i = 0; i < n; ++i) {
            const auto& s0 = smps[(i + n - step) % n];
            const auto& s1 = smps[i];
            const auto& s2 = smps[(i + step) % n];
            cv::Vec3 p0 = s0.center + s0.right * (rawOff[(i + n - step) % n] * s0.halfWidthM);
            cv::Vec3 p1 = s1.center + s1.right * (rawOff[i] * s1.halfWidthM);
            cv::Vec3 p2 = s2.center + s2.right * (rawOff[(i + step) % n] * s2.halfWidthM);
            float d01x = p1.x - p0.x, d01z = p1.z - p0.z;
            float d12x = p2.x - p1.x, d12z = p2.z - p1.z;
            float l01 = std::hypot(d01x, d01z);
            float l12 = std::hypot(d12x, d12z);
            if (l01 > 0.5f && l12 > 0.5f) {
                float cross = d01x * d12z - d01z * d12x;
                float dotv = d01x * d12x + d01z * d12z;
                float ang = std::atan2(cross, dotv);
                effCurv[i] = std::fabs(ang) / (0.5f * (l01 + l12));
            } else {
                effCurv[i] = std::fabs(s1.curvature);
            }
        }
        for (size_t i = 0; i < n; ++i) {
            effCurv[i] = std::max(effCurv[i], 0.55f * std::fabs(smps[i].curvature));
        }
    } else {
        for (size_t i = 0; i < n; ++i) effCurv[i] = std::fabs(smps[i].curvature);
    }

    for (size_t i = 0; i < n; ++i) {
        int sec = std::clamp(static_cast<int>(smps[i].s / totalLen * kNumSectors), 0, kNumSectors - 1);
        float w = smps[i].wetness;
        float aLat = (p.aLatDry * (1.0f - w) + p.aLatWet * w) * p.sectorSpeedMult[sec];
        float bankBoost = std::max(0.0f, std::fabs(smps[i].bankRad) * 9.81f * 0.4f);
        aLat += bankBoost;
        float k = std::max(effCurv[i], 1e-4f);
        float v = std::sqrt(aLat / k);
        plan.targetSpeed[i] = std::clamp(v, 7.0f, 70.0f);
    }

    for (int wrap = 0; wrap < 2; ++wrap) {
        for (int ii = static_cast<int>(n) - 1; ii >= 0; --ii) {
            size_t i = static_cast<size_t>(ii);
            size_t j = (i + 1) % n;
            float w = smps[i].wetness;
            float bDecel = p.brakeDecelDry * (1.0f - w) + p.brakeDecelWet * w;
            float effDecel = std::max(2.5f, bDecel + 9.81f * smps[i].slope);
            float vAllow = std::sqrt(plan.targetSpeed[j] * plan.targetSpeed[j] + 2.0f * effDecel * ds);
            if (vAllow < plan.targetSpeed[i]) plan.targetSpeed[i] = vAllow;
        }
    }

    for (size_t i = 0; i < n; ++i) {
        size_t j = (i + 1) % n;
        float effAccel = std::max(1.5f, p.maxAccel - 9.81f * smps[i].slope);
        float vReach = std::sqrt(plan.targetSpeed[i] * plan.targetSpeed[i] + 2.0f * effAccel * ds);
        if (vReach < plan.targetSpeed[j]) plan.targetSpeed[j] = vReach;
    }

    return plan;
}

static inline float samplePlanSpeed(const PrecomputedPlan& plan, float totalLen, float s) {
    const size_t n = plan.targetSpeed.size();
    float ws = cv::wrapPeriodic(s, totalLen);
    float idx = ws / totalLen * static_cast<float>(n);
    size_t i0 = static_cast<size_t>(std::floor(idx)) % n;
    size_t i1 = (i0 + 1) % n;
    float f = idx - std::floor(idx);
    return plan.targetSpeed[i0] * (1.0f - f) + plan.targetSpeed[i1] * f;
}

static inline float samplePlanOffset(const PrecomputedPlan& plan, float totalLen, float s) {
    const size_t n = plan.targetOffsetFrac.size();
    float ws = cv::wrapPeriodic(s, totalLen);
    float idx = ws / totalLen * static_cast<float>(n);
    size_t i0 = static_cast<size_t>(std::floor(idx)) % n;
    size_t i1 = (i0 + 1) % n;
    float f = idx - std::floor(idx);
    return plan.targetOffsetFrac[i0] * (1.0f - f) + plan.targetOffsetFrac[i1] * f;
}

cv::VehicleControls computeControl(
    const cv::Track& track,
    const PrecomputedPlan& plan,
    const ControllerParams& p,
    const cv::VehicleState& st,
    float sNear,
    float latOff)
{
    const float totalLen = track.totalLength();
    float speed = std::max(0.0f, st.forwardSpeedMps());

    float lookM = std::clamp(p.lookaheadBase + p.lookaheadSpeed * speed, 7.0f, 52.0f);
    cv::TrackSample tSmp = track.sampleAtS(sNear + lookM);
    float offFrac = samplePlanOffset(plan, totalLen, sNear + lookM * p.steerSpeedScale);
    cv::Vec3 targetPt = tSmp.center + tSmp.right * (offFrac * tSmp.halfWidthM);

    cv::Vec3 toT = targetPt - st.position;
    cv::Vec3 fwd = st.forwardDir();
    cv::Vec3 rgt = st.rightDir();
    float fDot = cv::dot(toT, fwd);
    float rDot = cv::dot(toT, rgt);
    float errAng = std::atan2(rDot, std::max(0.5f, fDot));

    float yawRate = cv::dot(st.angularVel, st.upDir());
    float steerCmd = errAng + yawRate * p.steerYawDamp;

    float vNow = samplePlanSpeed(plan, totalLen, sNear);
    float vAhead = samplePlanSpeed(plan, totalLen, sNear + std::max(4.0f, speed * 0.25f));
    float vTarget = std::min(vNow, vAhead);

    cv::TrackSample curSmp = track.sampleAtS(sNear);
    if (std::fabs(latOff) > curSmp.halfWidthM - 1.1f) {
        vTarget *= 0.88f;
    }

    cv::VehicleControls ctrl{};
    if (steerCmd > p.steerDeadband) ctrl.keyD = true;
    else if (steerCmd < -p.steerDeadband) ctrl.keyA = true;

    float vDiff = speed - vTarget;
    if (vDiff > p.brakeMargin) {
        ctrl.keyS = true;
        if (std::fabs(curSmp.curvature) > p.handbrakeCurv && std::fabs(errAng) > 0.35f && speed > 14.0f) {
            ctrl.keyHandbrake = true;
        }
    } else if (vDiff <= p.throttleMargin) {
        ctrl.keyW = true;
    } else {
        ctrl.keyW = (vDiff < 0.0f);
    }

    return ctrl;
}

RunMetrics simulate(
    const cv::Track& track,
    int targetLaps,
    uint64_t maxTicks,
    const std::vector<uint8_t>* replayActions,
    const PrecomputedPlan* plan,
    const ControllerParams* params,
    bool computeHashes)
{
    RunMetrics m{};
    m.targetLaps = targetLaps;
    const auto& gates = track.gates();
    const uint32_t numGates = static_cast<uint32_t>(gates.size());
    m.totalGatesNeeded = numGates * static_cast<uint32_t>(targetLaps) + 1u;

    cv::VehiclePhysics veh;
    cv::Vec3 sp; cv::Quat sr;
    track.getStartPose(sp, sr);
    veh.reset(sp, sr);

    uint32_t nextGateIdx = 0;
    uint32_t gatesPassed = 0;
    uint64_t lapStartTick = 0;
    int lapCount = 0;
    double speedSum = 0.0;
    uint64_t digest = 14695981039346656037ULL;
    Sha256 stateSha;

    if (!replayActions) m.actions.reserve(maxTicks);

    const uint64_t limit = replayActions ? static_cast<uint64_t>(replayActions->size()) : maxTicks;
    constexpr float dt = cv::VehicleConfig::kFixedDt;
    const float totalLen = track.totalLength();

    float lastS = track.findNearestTrackS(sp);
    float totalProgress = 0.0f;
    bool startCrossed = false;

    for (uint64_t tick = 0; tick < limit; ++tick) {
        cv::Vec3 prevPos = veh.state().position;
        float latOff = 0.0f, hDiff = 0.0f;
        float sNear = track.findNearestTrackS(prevPos, &latOff, &hDiff);

        cv::VehicleControls ctrl{};
        uint8_t mask = 0;
        if (replayActions) {
            mask = (*replayActions)[tick];
            ctrl = decodeAction(mask);
        } else {
            ctrl = computeControl(track, *plan, *params, veh.state(), sNear, latOff);
            mask = encodeAction(ctrl);
            m.actions.push_back(mask);
        }

        veh.step(dt, ctrl, &track, false);
        const cv::VehicleState& st = veh.state();
        cv::Vec3 currPos = st.position;

        float cLat = 0.0f, cHDiff = 0.0f;
        float cS = track.findNearestTrackS(currPos, &cLat, &cHDiff);
        cv::TrackSample ns = track.sampleAtS(cS);
        float absLat = std::fabs(cLat);
        if (absLat > m.maxAbsLatM) m.maxAbsLatM = absLat;
        if (absLat > ns.halfWidthM + 1.5f || cHDiff < -2.5f) {
            m.offTrackTicks++;
        }
        if (st.lastCollision.occurred) {
            m.wallCollisions++;
        }
        float alongVel = cv::dot(st.linearVel, ns.forward);
        if (alongVel < -2.6f) m.wrongWayTicks++;

        float spd = st.speedMps();
        if (spd > m.maxSpeedMps) m.maxSpeedMps = spd;
        speedSum += spd;

        float ds = cS - lastS;
        if (ds < -totalLen * 0.5f) ds += totalLen;
        if (ds >  totalLen * 0.5f) ds -= totalLen;
        if (startCrossed) totalProgress += ds;
        lastS = cS;

        cv::Vec3 moveSeg = currPos - prevPos;
        if (moveSeg.lengthSq() >= 1e-10f) {
            const cv::CheckpointGate& g = gates[nextGateIdx];
            float dPrev = cv::dot(prevPos - g.center, g.forward);
            float dCurr = cv::dot(currPos - g.center, g.forward);
            if (dPrev < 0.0f && dCurr >= 0.0f) {
                float denom = dCurr - dPrev;
                float t = (std::fabs(denom) > 1e-7f) ? cv::saturate(-dPrev / denom) : 0.5f;
                cv::Vec3 hitPt = cv::lerp(prevPos, currPos, t);
                cv::Vec3 rel = hitPt - g.center;
                if (std::fabs(cv::dot(rel, g.right)) <= g.halfWidthM &&
                    std::fabs(cv::dot(rel, g.up)) <= g.halfHeightM) {
                    gatesPassed++;
                    if (gatesPassed == 1) {
                        startCrossed = true;
                        lapStartTick = tick + 1;
                    } else if (nextGateIdx == 0) {
                        double lt = static_cast<double>(tick + 1 - lapStartTick) * dt;
                        if (lapCount < 2) m.lapTimesS[lapCount] = lt;
                        lapCount++;
                        lapStartTick = tick + 1;
                    }
                    nextGateIdx = (nextGateIdx + 1) % numGates;
                }
            }
        }

        fnvMixFloat(digest, currPos.x);
        fnvMixFloat(digest, currPos.y);
        fnvMixFloat(digest, currPos.z);
        fnvMixFloat(digest, st.rotation.x);
        fnvMixFloat(digest, st.rotation.y);
        fnvMixFloat(digest, st.rotation.z);
        fnvMixFloat(digest, st.rotation.w);
        fnvMixFloat(digest, st.linearVel.x);
        fnvMixFloat(digest, st.linearVel.y);
        fnvMixFloat(digest, st.linearVel.z);
        fnvMixFloat(digest, st.steerAngleRad);
        fnvMix(digest, static_cast<uint64_t>(st.gear));
        fnvMix(digest, static_cast<uint64_t>(gatesPassed));

        if (computeHashes) {
            stateSha.updateFloat(currPos.x);
            stateSha.updateFloat(currPos.y);
            stateSha.updateFloat(currPos.z);
            stateSha.updateFloat(st.rotation.x);
            stateSha.updateFloat(st.rotation.y);
            stateSha.updateFloat(st.rotation.z);
            stateSha.updateFloat(st.rotation.w);
            stateSha.updateFloat(st.linearVel.x);
            stateSha.updateFloat(st.linearVel.y);
            stateSha.updateFloat(st.linearVel.z);
            stateSha.updateFloat(st.steerAngleRad);
            uint8_t gb = static_cast<uint8_t>(st.gear);
            stateSha.update(&gb, 1);
            stateSha.update(&gatesPassed, sizeof(gatesPassed));
            stateSha.update(&mask, 1);
        }

        m.totalTicks = tick + 1;
        if (lapCount >= targetLaps) {
            m.finished = true;
            m.finishTick = tick + 1;
            m.finishTimeS = static_cast<double>(m.finishTick) * dt;
            break;
        }
    }

    m.lapsCompleted = lapCount;
    m.gatesPassed = gatesPassed;
    m.finalProgressM = totalProgress;
    m.avgSpeedMps = (m.totalTicks > 0) ? static_cast<float>(speedSum / m.totalTicks) : 0.0f;
    m.stateDigestU64 = digest;

    if (computeHashes) {
        m.determinismHash = "sha256:" + stateSha.hexDigest();
        const auto& acts = replayActions ? *replayActions : m.actions;
        if (replayActions) m.actions = *replayActions;
        std::ostringstream aoss;
        aoss << '[';
        for (size_t i = 0; i < acts.size(); ++i) {
            if (i > 0) aoss << ',';
            aoss << static_cast<int>(acts[i]);
        }
        aoss << ']';
        std::string astr = aoss.str();
        Sha256 actSha;
        actSha.update(astr.data(), astr.size());
        m.actionsSha256 = "sha256:" + actSha.hexDigest();
    }

    return m;
}

double scoreRun(const RunMetrics& m, float totalLen) {
    double violationPenalty =
        double(m.wallCollisions) * 500.0 +
        double(m.offTrackTicks) * 20.0 +
        double(m.wrongWayTicks) * 50.0;
    if (m.finished) {
        return m.finishTimeS + violationPenalty;
    }
    double goalDist = double(totalLen) * double(m.targetLaps);
    double rem = std::max(0.0, goalDist - double(m.finalProgressM));
    return 10000.0 + rem * 10.0 + violationPenalty;
}

ControllerParams makeBaselineParams() {
    ControllerParams p;
    p.aLatDry = 5.4f;
    p.aLatWet = 3.8f;
    p.brakeDecelDry = 6.2f;
    p.brakeDecelWet = 4.5f;
    p.maxAccel = 5.8f;
    p.racingLineGain = 0.0f;
    p.lookaheadBase = 10.5f;
    p.lookaheadSpeed = 0.45f;
    p.steerDeadband = 0.045f;
    p.steerYawDamp = 0.16f;
    p.brakeMargin = 0.8f;
    p.throttleMargin = -0.6f;
    return p;
}

ControllerParams optimizeTasParams(const cv::Track& track, int targetLaps, uint64_t maxTicks, uint64_t seed) {
    Rng rng(seed);
    ControllerParams best;
    best.aLatDry = 8.2f;
    best.aLatWet = 6.0f;
    best.brakeDecelDry = 8.8f;
    best.brakeDecelWet = 6.4f;
    best.maxAccel = 6.5f;
    best.racingLineGain = 0.85f;
    best.lineWidthFrac = 0.72f;
    best.lookaheadBase = 9.0f;
    best.lookaheadSpeed = 0.36f;
    best.steerDeadband = 0.025f;
    best.steerYawDamp = 0.12f;
    best.brakeMargin = 0.6f;
    best.throttleMargin = -0.2f;
    best.steerSpeedScale = 1.0f;

    auto eval = [&](const ControllerParams& cp) -> double {
        PrecomputedPlan pl = buildPlan(track, cp);
        RunMetrics m = simulate(track, targetLaps, maxTicks, nullptr, &pl, &cp, false);
        return scoreRun(m, track.totalLength());
    };

    double bestScore = eval(best);
    std::cerr << "  [opt init] score=" << std::fixed << std::setprecision(4) << bestScore << std::endl;

    for (int iter = 0; iter < 90; ++iter) {
        ControllerParams cand = best;
        float temp = (iter < 45) ? 1.0f : 0.4f;
        auto j = [&](float& v, float delta, float lo, float hi) {
            if (rng.next01() < 0.45) {
                v = std::clamp(v + static_cast<float>(rng.uniform(-delta * temp, delta * temp)), lo, hi);
            }
        };
        j(cand.aLatDry, 2.5f, 5.5f, 14.0f);
        j(cand.aLatWet, 2.0f, 3.5f, 11.0f);
        j(cand.brakeDecelDry, 2.2f, 5.5f, 13.0f);
        j(cand.brakeDecelWet, 1.8f, 4.0f, 10.5f);
        j(cand.racingLineGain, 0.45f, 0.0f, 1.4f);
        j(cand.lineWidthFrac, 0.15f, 0.45f, 0.85f);
        j(cand.lookaheadBase, 3.0f, 5.0f, 16.0f);
        j(cand.lookaheadSpeed, 0.14f, 0.20f, 0.65f);
        j(cand.steerDeadband, 0.02f, 0.008f, 0.08f);
        j(cand.steerYawDamp, 0.08f, 0.02f, 0.30f);
        j(cand.brakeMargin, 0.9f, -0.5f, 3.0f);
        j(cand.throttleMargin, 0.8f, -1.5f, 1.5f);
        j(cand.steerSpeedScale, 0.30f, 0.55f, 1.45f);

        double sc = eval(cand);
        if (sc < bestScore) {
            bestScore = sc;
            best = cand;
            std::cerr << "  [global " << iter << "] new best=" << std::fixed << std::setprecision(4) << bestScore
                      << " aLat=" << best.aLatDry << "/" << best.aLatWet
                      << " brk=" << best.brakeDecelDry << " line=" << best.racingLineGain
                      << " la=" << best.lookaheadBase << "+" << best.lookaheadSpeed << "v"
                      << std::endl;
        }
    }

    for (int pass = 0; pass < 2; ++pass) {
        float stepSpd = (pass == 0) ? 0.14f : 0.06f;
        float stepLine = (pass == 0) ? 0.20f : 0.10f;
        for (int sec = 0; sec < kNumSectors; ++sec) {
            for (float dir : {1.0f, 2.0f, -1.0f}) {
                ControllerParams cand = best;
                cand.sectorSpeedMult[sec] = std::clamp(cand.sectorSpeedMult[sec] + dir * stepSpd, 0.65f, 1.80f);
                double sc = eval(cand);
                if (sc < bestScore) {
                    bestScore = sc;
                    best = cand;
                    std::cerr << "  [sec " << sec << " spd p" << pass << "] best=" << std::fixed << std::setprecision(4)
                              << bestScore << " mult=" << best.sectorSpeedMult[sec] << std::endl;
                    break;
                }
            }
            for (float dir : {-1.0f, 1.0f}) {
                ControllerParams cand = best;
                cand.sectorLineBias[sec] = std::clamp(cand.sectorLineBias[sec] + dir * stepLine, -0.55f, 0.55f);
                double sc = eval(cand);
                if (sc < bestScore) {
                    bestScore = sc;
                    best = cand;
                    std::cerr << "  [sec " << sec << " line p" << pass << "] best=" << std::fixed << std::setprecision(4)
                              << bestScore << " bias=" << best.sectorLineBias[sec] << std::endl;
                    break;
                }
            }
        }
    }

    return best;
}

void writeJsonResult(
    const std::string& outPath,
    const std::string& levelId,
    const std::string& agentId,
    uint64_t rngSeed,
    const RunMetrics& r1,
    const RunMetrics& r2,
    double optSeconds,
    const std::string& notes)
{
    bool dblPass = (r1.determinismHash == r2.determinismHash) &&
                   (r1.actionsSha256 == r2.actionsSha256) &&
                   (r1.stateDigestU64 == r2.stateDigestU64) &&
                   (r1.finishTick == r2.finishTick);
    if (!dblPass) {
        std::cerr << "ERROR: DOUBLE-RUN MISMATCH!" << std::endl;
        std::exit(2);
    }

    std::ofstream out(outPath);
    out << std::fixed << std::setprecision(6);
    out << "{\n";
    out << "  \"schema_version\": \"1.0\",\n";
    out << "  \"game_id\": \"ext_cpp_ai_racing_benchmark\",\n";
    out << "  \"commit_sha\": \"3a50cf88\",\n";
    out << "  \"level_id\": \"" << levelId << "\",\n";
    out << "  \"rng_seed\": " << rngSeed << ",\n";
    out << "  \"tick_rate_hz\": 120,\n";
    out << "  \"actions\": [";
    for (size_t i = 0; i < r1.actions.size(); ++i) {
        if (i > 0) out << ",";
        out << static_cast<int>(r1.actions[i]);
    }
    out << "],\n";
    out << "  \"final_score\": " << (r1.finished ? r1.finishTimeS : 9999.0) << ",\n";
    out << "  \"frames_or_moves\": " << r1.totalTicks << ",\n";
    out << "  \"metric_label\": \"lap_time_s\",\n";
    out << "  \"higher_is_better\": false,\n";
    out << "  \"determinism_hash\": \"" << r1.determinismHash << "\",\n";
    out << "  \"actions_sha256\": \"" << r1.actionsSha256 << "\",\n";
    out << "  \"agent_id\": \"" << agentId << "\",\n";
    out << "  \"verified_at\": \"2026-12-25T20:40:00Z\",\n";
    out << "  \"verified_double_run\": true,\n";
    out << "  \"notes\": \"" << notes << "\",\n";
    out << "  \"extra\": {\n";
    out << "    \"solved\": " << (r1.finished && r1.wallCollisions == 0 && r1.offTrackTicks == 0 ? "true" : "false") << ",\n";
    out << "    \"finished\": " << (r1.finished ? "true" : "false") << ",\n";
    out << "    \"laps_completed\": " << r1.lapsCompleted << ",\n";
    out << "    \"target_laps\": " << r1.targetLaps << ",\n";
    out << "    \"lap_times_s\": [";
    for (int i = 0; i < r1.lapsCompleted && i < 2; ++i) {
        if (i > 0) out << ", ";
        out << r1.lapTimesS[i];
    }
    out << "],\n";
    out << "    \"gates_passed\": " << r1.gatesPassed << ",\n";
    out << "    \"total_gates_needed\": " << r1.totalGatesNeeded << ",\n";
    out << "    \"wall_collisions\": " << r1.wallCollisions << ",\n";
    out << "    \"off_track_ticks\": " << r1.offTrackTicks << ",\n";
    out << "    \"wrong_way_ticks\": " << r1.wrongWayTicks << ",\n";
    out << "    \"max_abs_lat_m\": " << r1.maxAbsLatM << ",\n";
    out << "    \"max_speed_kmh\": " << (r1.maxSpeedMps * 3.6f) << ",\n";
    out << "    \"avg_speed_kmh\": " << (r1.avgSpeedMps * 3.6f) << ",\n";
    out << "    \"final_progress_m\": " << r1.finalProgressM << ",\n";
    out << "    \"state_digest_u64\": \"" << r1.stateDigestU64 << "\",\n";
    out << "    \"double_run_hash_match\": true,\n";
    out << "    \"opt_seconds\": " << optSeconds << ",\n";
    out << "    \"action_encoding\": \"5-bit mask: bit0=W bit1=S bit2=A bit3=D bit4=Space\"\n";
    out << "  }\n";
    out << "}\n";
}

} // namespace

int main(int argc, char** argv) {
    std::string mode = (argc > 1) ? argv[1] : "baseline";
    int targetLaps = (argc > 2) ? std::stoi(argv[2]) : 1;
    std::string outPath = (argc > 3) ? argv[3] : "out.json";
    uint64_t optSeed = (argc > 4) ? std::stoull(argv[4]) : 42ULL;

    const uint64_t trackSeed = 20261221ULL;
    cv::Track track;
    track.generate(false, trackSeed);

    const uint64_t maxTicks = (targetLaps == 1) ? 14400ULL : 28800ULL;
    const std::string levelId = (targetLaps == 1)
        ? "passo_del_mare_1lap_standing"
        : "passo_del_mare_2lap_standing";

    auto t0 = std::chrono::steady_clock::now();
    ControllerParams params;
    std::string agentId;
    std::string notes;
    if (mode == "baseline") {
        params = makeBaselineParams();
        agentId = "baseline_centerline_p";
        notes = "makarov-mm/ai-racing-benchmark (3a50cf88, MIT) C++20 Gemini/src/core headless 120Hz Pacejka+V6 adapter; centerline baseline, double-run EXACT_EQ verified.";
    } else if (mode == "tas_opt") {
        std::cerr << "Optimizing " << levelId << " (seed=" << optSeed << ")..." << std::endl;
        params = optimizeTasParams(track, targetLaps, maxTicks, optSeed);
        agentId = "tas_racing_line_opt";
        notes = "makarov-mm/ai-racing-benchmark (3a50cf88, MIT) C++20 Gemini/src/core headless 120Hz Pacejka+V6 adapter; racing-line + friction-circle + sector TAS opt, double-run EXACT_EQ verified.";
    } else {
        std::cerr << "Unknown mode: " << mode << std::endl;
        return 1;
    }
    auto t1 = std::chrono::steady_clock::now();
    double optSec = std::chrono::duration<double>(t1 - t0).count();

    PrecomputedPlan plan = buildPlan(track, params);
    RunMetrics gen = simulate(track, targetLaps, maxTicks, nullptr, &plan, &params, false);

    // Exact double-run replay verification strictly from the recorded uint8_t action array
    RunMetrics rep1 = simulate(track, targetLaps, maxTicks, &gen.actions, nullptr, nullptr, true);
    RunMetrics rep2 = simulate(track, targetLaps, maxTicks, &gen.actions, nullptr, nullptr, true);

    std::cout << levelId << " | " << agentId
              << " | finished=" << rep1.finished
              << " laps=" << rep1.lapsCompleted << "/" << targetLaps
              << " gates=" << rep1.gatesPassed << "/" << rep1.totalGatesNeeded
              << " ticks=" << rep1.totalTicks
              << " time=" << std::fixed << std::setprecision(4) << rep1.finishTimeS << "s"
              << " walls=" << rep1.wallCollisions
              << " offtrack=" << rep1.offTrackTicks
              << " wrongway=" << rep1.wrongWayTicks
              << " maxSpd=" << std::setprecision(1) << (rep1.maxSpeedMps * 3.6f) << "km/h"
              << " avgSpd=" << (rep1.avgSpeedMps * 3.6f) << "km/h"
              << " maxLat=" << std::setprecision(2) << rep1.maxAbsLatM << "m"
              << " match=" << ((rep1.determinismHash == rep2.determinismHash && rep1.actionsSha256 == rep2.actionsSha256) ? "PASS" : "FAIL")
              << " opt=" << optSec << "s"
              << std::endl;
    std::cout << "  det_hash=" << rep1.determinismHash << std::endl;
    std::cout << "  act_hash=" << rep1.actionsSha256 << std::endl;

    writeJsonResult(outPath, levelId, agentId, trackSeed, rep1, rep2, optSec, notes);
    return 0;
}
