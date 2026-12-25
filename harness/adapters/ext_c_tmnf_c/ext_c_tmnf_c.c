/*
 * Pure-C deterministic open-tas-bench adapter for adonis-singh/TMNF-C (MIT, eb6be045970e).
 *
 * Honesty note: upstream TMNF-C does NOT bundle proprietary TrackMania Nations Forever
 * game assets (TMNF_GAME_MASK, .trk track snapshots, vehicle tuning snapshots, or campaign
 * route captures). This adapter constructs a self-contained synthetic Stadium-like vehicle
 * fixture and 3-turn S-chicane time-trial course that steps directly through TMNF-C's real
 * unmodified 100 Hz C physics core:
 *   - CTrackManiaControlPlayerInput_UpdateVehicleStateFromInputs()
 *   - CSceneVehicleCar_ComputeForcesModel6() (with CFuncKeys_Compile()-backed curves)
 *   - CHmsZoneDynamic_PhysicsStep2(&world, 10)
 *
 * Zero RNG, zero wall-clock calls, zero DOM. Compiled with upstream bit-exact FP flags:
 *   -std=c11 -ffp-contract=off -fno-fast-math -fno-math-errno -fno-tree-slp-vectorize
 */
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "physics.h"
#include "track.h"
#include "tmnf_fp.h"
#include "vehicle.h"
#include "vehicle_aux.h"
#include "vehicle_contact.h"
#include "vehicle_curve.h"
#include "vehicle_model6.h"

#define TICK_MS 10
#define DT_SEC 0.01f
#define MAX_TICKS_CAP 2400
#define ROAD_HALF_WIDTH 10.0f
#define NUM_ACTIONS 9

typedef struct {
	const char *name;
	int8_t gas;
	int8_t brake;
	int8_t steer; /* -1 left, 0 straight, +1 right */
} ActionDef;

static const ActionDef ACTIONS[NUM_ACTIONS] = {
	{ "G",  1, 0,  0 },
	{ "GL", 1, 0, -1 },
	{ "GR", 1, 0,  1 },
	{ "L",  0, 0, -1 },
	{ "R",  0, 0,  1 },
	{ "B",  0, 1,  0 },
	{ "BL", 0, 1, -1 },
	{ "BR", 0, 1,  1 },
	{ "C",  0, 0,  0 },
};

static int parse_action(const char *s) {
	for (int i = 0; i < NUM_ACTIONS; ++i) {
		if (strcmp(s, ACTIONS[i].name) == 0) return i;
	}
	return -1;
}

typedef struct {
	float x;
	float z;
} Vec2;

#define TRACK_WP_COUNT 17
static const Vec2 TRACK_WP[TRACK_WP_COUNT] = {
	{   0.0f,   0.0f },
	{   0.0f,  30.0f },
	{   2.0f,  58.0f },
	{  12.0f,  84.0f },
	{  28.0f, 108.0f },
	{  38.0f, 132.0f }, /* Right apex */
	{  34.0f, 156.0f },
	{  16.0f, 178.0f },
	{  -8.0f, 198.0f },
	{ -28.0f, 220.0f }, /* Left apex */
	{ -32.0f, 246.0f },
	{ -20.0f, 270.0f },
	{  -6.0f, 294.0f },
	{   0.0f, 316.0f },
	{   0.0f, 340.0f }, /* Finish gate */
	{   0.0f, 365.0f },
	{   0.0f, 390.0f },
};
#define FINISH_WP_IDX 14
#define NUM_CHECKPOINTS 3
static const int CHECKPOINT_WPS[NUM_CHECKPOINTS] = { 5, 9, 12 };

static float TRACK_CUM_LEN[TRACK_WP_COUNT];
static float TRACK_FINISH_DIST;

static void init_track_geom(void) {
	TRACK_CUM_LEN[0] = 0.0f;
	for (int i = 1; i < TRACK_WP_COUNT; ++i) {
		float dx = TRACK_WP[i].x - TRACK_WP[i - 1].x;
		float dz = TRACK_WP[i].z - TRACK_WP[i - 1].z;
		TRACK_CUM_LEN[i] = TRACK_CUM_LEN[i - 1] + x87_sqrt(x87_add(x87_mul(dx, dx), x87_mul(dz, dz)));
	}
	TRACK_FINISH_DIST = TRACK_CUM_LEN[FINISH_WP_IDX];
}

typedef struct {
	float progress;
	float lateral;
	int seg_idx;
} TrackProj;

static TrackProj project_track(float x, float z, int hint_seg) {
	int lo = hint_seg - 2;
	int hi = hint_seg + 4;
	if (lo < 0) lo = 0;
	if (hi >= TRACK_WP_COUNT - 1) hi = TRACK_WP_COUNT - 2;

	float best_d2 = 1e30f;
	float best_prog = 0.0f;
	int best_seg = lo;
	for (int i = lo; i <= hi; ++i) {
		float ax = TRACK_WP[i].x, az = TRACK_WP[i].z;
		float bx = TRACK_WP[i + 1].x, bz = TRACK_WP[i + 1].z;
		float sx = bx - ax, sz = bz - az;
		float len2 = sx * sx + sz * sz;
		float t = len2 > 1e-6f ? ((x - ax) * sx + (z - az) * sz) / len2 : 0.0f;
		if (t < 0.0f) t = 0.0f;
		if (t > 1.0f) t = 1.0f;
		float px = ax + t * sx;
		float pz = az + t * sz;
		float dx = x - px, dz = z - pz;
		float d2 = dx * dx + dz * dz;
		if (d2 < best_d2) {
			best_d2 = d2;
			best_seg = i;
			best_prog = TRACK_CUM_LEN[i] + t * (TRACK_CUM_LEN[i + 1] - TRACK_CUM_LEN[i]);
		}
	}
	TrackProj out = { best_prog, x87_sqrt(best_d2), best_seg };
	return out;
}

typedef struct {
	float accel_pos[6], accel_val[6];
	float side_pos[4], side_val[4];
	float steer_slow_pos[4], steer_slow_val[4];
	float steer_torq_pos[4], steer_torq_val[4];
	float rear_pos[3], rear_val[3];
	float zero_pos[2], zero_val[2];
	float one_pos[2], one_val[2];
	float slip_pos[3], slip_val[3];
	float burn_pos[2], burn_val[2];

	CFuncKeysReal c_accel;
	CFuncKeysReal c_side;
	CFuncKeysReal c_steer_slow;
	CFuncKeysReal c_steer_torq;
	CFuncKeysReal c_rear;
	CFuncKeysReal c_zero;
	CFuncKeysReal c_one;
	CFuncKeysReal c_slip;
	CFuncKeysReal c_burn;
	CSceneVehicleCarTuningCurveSet set;
	CSceneVehicleCarModel6Tuning m6_tuning;
	TMNFVehicleContactTuning contact_tuning;
	CSceneVehicleCarTuning car_tuning;
	CSceneVehicleCarTuningAux aux_tuning;
	TMNFVehicleGroundMaterial gmat[2];
	const TMNFVehicleGroundMaterial *gmat_ptrs[2];
	uint32_t gmat_indices[32];
	uint8_t no_water_cells[32 * 32];
	TmnfTrackWater no_water;
} SharedTuning;

static SharedTuning G_TUNING;

static void init_curve(CFuncKeysReal *c, uint32_t count, const float *pos, const float *val) {
	memset(c, 0, sizeof(*c));
	c->keys.count = count;
	c->keys.positions = pos;
	c->values = val;
	c->interpolation = 1;
	CFuncKeys_Compile(&c->keys);
}

static void init_shared_tuning(void) {
	SharedTuning *t = &G_TUNING;
	memset(t, 0, sizeof(*t));

	float ap[6] = { 0.0f, 40.0f, 100.0f, 180.0f, 260.0f, 340.0f };
	float av[6] = { 26.0f, 24.0f, 18.0f, 12.0f, 6.0f, 0.0f };
	memcpy(t->accel_pos, ap, sizeof(ap));
	memcpy(t->accel_val, av, sizeof(av));
	init_curve(&t->c_accel, 6, t->accel_pos, t->accel_val);

	float sp[4] = { 0.0f, 80.0f, 200.0f, 360.0f };
	float sv[4] = { 30.0f, 28.0f, 22.0f, 16.0f };
	memcpy(t->side_pos, sp, sizeof(sp));
	memcpy(t->side_val, sv, sizeof(sv));
	init_curve(&t->c_side, 4, t->side_pos, t->side_val);

	float ssp[4] = { 0.0f, 100.0f, 220.0f, 360.0f };
	float ssv[4] = { 0.0f, 0.2f, 0.6f, 1.0f };
	memcpy(t->steer_slow_pos, ssp, sizeof(ssp));
	memcpy(t->steer_slow_val, ssv, sizeof(ssv));
	init_curve(&t->c_steer_slow, 4, t->steer_slow_pos, t->steer_slow_val);

	float stp[4] = { 0.0f, 40.0f, 160.0f, 360.0f };
	float stv[4] = { 0.0f, 3.8f, 2.5f, 1.5f };
	memcpy(t->steer_torq_pos, stp, sizeof(stp));
	memcpy(t->steer_torq_val, stv, sizeof(stv));
	init_curve(&t->c_steer_torq, 4, t->steer_torq_pos, t->steer_torq_val);

	float rp[3] = { 0.0f, 40.0f, 120.0f };
	float rv[3] = { 16.0f, 10.0f, 0.0f };
	memcpy(t->rear_pos, rp, sizeof(rp));
	memcpy(t->rear_val, rv, sizeof(rv));
	init_curve(&t->c_rear, 3, t->rear_pos, t->rear_val);

	float zp[2] = { 0.0f, 400.0f };
	float zv[2] = { 0.0f, 0.0f };
	memcpy(t->zero_pos, zp, sizeof(zp));
	memcpy(t->zero_val, zv, sizeof(zv));
	init_curve(&t->c_zero, 2, t->zero_pos, t->zero_val);

	float op[2] = { 0.0f, 400.0f };
	float ov[2] = { 1.0f, 1.0f };
	memcpy(t->one_pos, op, sizeof(op));
	memcpy(t->one_val, ov, sizeof(ov));
	init_curve(&t->c_one, 2, t->one_pos, t->one_val);

	float slp[3] = { 0.0f, 100.0f, 360.0f };
	float slv[3] = { 14.0f, 10.0f, 4.0f };
	memcpy(t->slip_pos, slp, sizeof(slp));
	memcpy(t->slip_val, slv, sizeof(slv));
	init_curve(&t->c_slip, 3, t->slip_pos, t->slip_val);

	float bp[2] = { 0.0f, 400.0f };
	float bv[2] = { 10.0f, 10.0f };
	memcpy(t->burn_pos, bp, sizeof(bp));
	memcpy(t->burn_val, bv, sizeof(bv));
	init_curve(&t->c_burn, 2, t->burn_pos, t->burn_val);

	t->set.accel_from_speed = &t->c_accel;
	t->set.rollover_lateral_from_speed = &t->c_zero;
	t->set.max_side_friction_from_speed = &t->c_side;
	t->set.lateral_contact_slowdown_from_speed = &t->c_zero;
	t->set.steer_slowdown_from_speed = &t->c_steer_slow;
	t->set.rollover_lateral_coef_from_angle = &t->c_zero;
	t->set.steer_drive_torque_from_speed = &t->c_steer_torq;
	t->set.m4_steer_radius_from_speed = &t->c_zero;
	t->set.m4_max_friction_force_from_speed = &t->c_zero;
	t->set.m5_slipping_accel_from_speed = &t->c_slip;
	t->set.m5_slipping_accel_scale = 1.0f;
	t->set.water_friction_from_speed = &t->c_zero;
	t->set.damper_max = 1.0f;
	t->set.damper_min = 0.0f;
	t->set.m6_damper_modulation = &t->c_one;
	t->set.m6_rear_gear_accel_from_speed = &t->c_rear;
	t->set.m6_rollover_lateral_from_speed_ratio = &t->c_zero;
	t->set.m6_burnout_radius_from_speed = &t->c_burn;
	t->set.m6_lateral_speed_from_burnout_radius = &t->c_zero;
	t->set.m6_donut_rollover_from_speed = &t->c_zero;
	t->set.m6_burnout_rollover_from_speed = &t->c_zero;

	t->m6_tuning.forward_speed_limit_scale = 1.0f;
	t->m6_tuning.reverse_speed_limit_scale = 1.0f;
	t->m6_tuning.brake_base = 24.0f;
	t->m6_tuning.brake_speed_scale = 0.4f;
	t->m6_tuning.forward_brake_limit_sliding = 18.0f;
	t->m6_tuning.forward_brake_limit = 34.0f;
	t->m6_tuning.speed_limit_force = 30.0f;
	t->m6_tuning.vertical_force_scale = 0.0f;
	t->m6_tuning.wheel_steer_sine_limit = 0.42f;
	t->m6_tuning.steer_slowdown_scale = 0.14f;
	t->m6_tuning.wheel_torque_scale = 1.0f;
	t->m6_tuning.sliding_steer_torque_scale = 0.65f;
	t->m6_tuning.lateral_force_scale = 18.0f;
	t->m6_tuning.sliding_lateral_limit_scale = 0.65f;
	t->m6_tuning.lateral_overflow_blend = 0.5f;
	t->m6_tuning.wheel_overflow_blend = 0.5f;
	t->m6_tuning.vertical_force_divisor = 1.0f;
	t->m6_tuning.traction_loss_scale = 0.2f;
	t->m6_tuning.burnout_trigger_scale = 100.0f;
	t->m6_tuning.burnout_trigger_limit = 1000.0f;
	t->m6_tuning.rollover_axis_min_length = 0.1f;
	t->m6_tuning.rollover_torque_x_scale = 0.0f;
	t->m6_tuning.rollover_torque_z_scale = 0.0f;
	t->m6_tuning.sliding_brake_scale = 0.7f;
	t->m6_tuning.braking_lateral_limit_scale = 0.85f;
	t->m6_tuning.reverse_brake_limit_sliding = 15.0f;
	t->m6_tuning.reverse_brake_limit = 22.0f;
	t->m6_tuning.burnout_speed_max = 0.0f;
	t->m6_tuning.burnout_speed_min = 0.0f;
	t->m6_tuning.burnout_enter_ticks = 999999u;
	t->m6_tuning.burnout_exit_ticks = 999999u;
	t->m6_tuning.material6_longitudinal_scale = 1.0f;
	t->m6_tuning.material6_gas_denominator = 1.0f;
	t->m6_tuning.material6_vertical_shape = 1.0f;
	t->m6_tuning.material6_vertical_scale = 0.0f;

	t->contact_tuning.curves = &t->set;
	t->contact_tuning.friction_model = 5;
	t->car_tuning.forward_speed_limit_scale = 1.0f;

	t->gmat[0].values[0] = 1.0f;
	t->gmat[0].values[1] = 1.0f;
	t->gmat[0].values[2] = 1.0f;
	t->gmat[0].values[3] = 1.0f;
	t->gmat[1].values[0] = 0.52f;
	t->gmat[1].values[1] = 0.70f;
	t->gmat[1].values[2] = 0.72f;
	t->gmat[1].values[3] = 0.42f;
	t->gmat_ptrs[0] = &t->gmat[0];
	t->gmat_ptrs[1] = &t->gmat[1];
	t->gmat_indices[0] = 0;
	t->gmat_indices[1] = 1;
	TmnfTrackWater nw = { 32.0f, 32.0f, 0.0f, 0.0f, 32, 32, 0, t->no_water_cells, 0, 0.0f, -992.0f };
	t->no_water = nw;
	t->aux_tuning.water_map = &t->no_water;
}

static void set_identity(GmMat3 *m) {
	memset(m, 0, sizeof(*m));
	m->m[0] = 1.0f;
	m->m[4] = 1.0f;
	m->m[8] = 1.0f;
}

static void set_yaw_mat(GmMat3 *m, float yaw) {
	float c = x87_cos(yaw);
	float s = x87_sin(yaw);
	memset(m, 0, sizeof(*m));
	m->m[0] = c;    m->m[1] = 0.0f; m->m[2] = s;
	m->m[3] = 0.0f; m->m[4] = 1.0f; m->m[5] = 0.0f;
	m->m[6] = -s;   m->m[7] = 0.0f; m->m[8] = c;
}

typedef struct {
	CHmsStateDyna live;
	CHmsStateDyna committed;
	CSceneVehicleCarModel6State m6_state;
	float yaw;
	float steering_value;
	float progress;
	float lateral;
	int seg_idx;
	uint32_t cp_mask;
	uint32_t cp_count;
	uint32_t tick;
	uint32_t off_track_ticks;
	uint32_t finished;
	uint32_t finish_tick;
	uint8_t on_grass;
	float last_gas, last_brake, last_steer, last_speed;
} SimState;

static void sim_reset(SimState *st) {
	memset(st, 0, sizeof(*st));
	st->live.quat.w = 1.0f;
	set_identity(&st->live.rot);
	set_identity(&st->live.invInertiaWorld);
	st->committed = st->live;
	st->m6_state.axle_width = 1.6f;
	st->m6_state.model_iso.m[0] = 1.0f;
	st->m6_state.model_iso.m[4] = 1.0f;
	st->m6_state.model_iso.m[8] = 1.0f;
}

static void sim_step(SimState *st, int action_idx) {
	if (st->finished) return;
	const ActionDef *act = &ACTIONS[action_idx];

	CHmsDynaParams params;
	memset(&params, 0, sizeof(params));
	params.mass = 1000.0f;
	params.substepLen = 1.0f;
	params.forceFieldScale = 1.0f;
	set_identity(&params.invInertiaBody);
	params.invInertiaBody.m[0] = 0.0f;
	params.invInertiaBody.m[4] = 0.0008f;
	params.invInertiaBody.m[8] = 0.0f;

	CHmsDyna dyna;
	memset(&dyna, 0, sizeof(dyna));
	dyna.params = &params;
	dyna.stateB = &st->committed;
	dyna.liveState = &st->live;
	dyna.dirtyFlag = 1;
	dyna.mode = 1;

	CSceneVehicleCarWheel wheels[4];
	memset(wheels, 0, sizeof(wheels));
	static const float wx[4] = { -0.8f, 0.8f, -0.8f, 0.8f };
	static const float wz[4] = {  1.3f, 1.3f, -1.3f, -1.3f };
	for (int i = 0; i < 4; ++i) {
		wheels[i].active = 1;
		wheels[i].steerable = (i < 2) ? 1 : 0;
		wheels[i].radius = 0.35f;
		wheels[i].offset_from_vehicle.x = wx[i];
		wheels[i].offset_from_vehicle.y = -0.35f;
		wheels[i].offset_from_vehicle.z = wz[i];
		wheels[i].real_time.has_ground_contact = 1;
		wheels[i].real_time.ground_contact_count = 1;
		wheels[i].real_time.contact_material_id = st->on_grass ? 1 : 0;
		wheels[i].real_time.field90.x = 0.0f;
		wheels[i].real_time.field90.y = 1.0f;
		wheels[i].real_time.field90.z = 0.0f;
	}

	CSceneVehicleCar car;
	memset(&car, 0, sizeof(car));
	car.dyna_state = &st->live;
	car.dyna_params = &params;
	car.tuning = &G_TUNING.car_tuning;
	car.wheels = wheels;
	car.wheel_count = 4;
	car.drive_mode = 0;

	TMNFRaceInputs r_in;
	memset(&r_in, 0, sizeof(r_in));
	if (act->gas) { r_in.accelerate = 1; r_in.accelerate_time = st->tick + 1; }
	if (act->brake) { r_in.brake = 1; r_in.brake_time = st->tick + 1; }
	if (act->steer < 0) { r_in.steer_left = 1; r_in.steer_left_time = st->tick + 1; }
	if (act->steer > 0) { r_in.steer_right = 1; r_in.steer_right_time = st->tick + 1; }
	CTrackManiaControlPlayerInput_UpdateVehicleStateFromInputs(&r_in, &car);

	float steer_target = car.input_steer;
	float max_delta = 0.08f;
	float diff = steer_target - st->steering_value;
	if (diff > max_delta) diff = max_delta;
	if (diff < -max_delta) diff = -max_delta;
	st->steering_value = x87_add(st->steering_value, diff);

	st->last_gas = car.input_gas;
	st->last_brake = car.input_brake;
	st->last_steer = st->steering_value;

	float c = x87_cos(st->yaw);
	float s = x87_sin(st->yaw);
	float vx = st->live.linVel.x;
	float vz = st->live.linVel.z;
	GmVec3 local_speed;
	local_speed.x = x87_sub(x87_mul(c, vx), x87_mul(s, vz));
	local_speed.y = 0.0f;
	local_speed.z = x87_add(x87_mul(s, vx), x87_mul(c, vz));
	car.current_local_speed = local_speed;

	GmVec3 local_ang = { 0.0f, st->live.angVel.y, 0.0f };

	CSceneVehicleMaterialBlendableVals mat;
	if (st->on_grass) {
		mat.acceleration = 0.52f;
		mat.braking = 0.70f;
		mat.steering = 0.72f;
		mat.lateral_grip = 0.42f;
	} else {
		mat.acceleration = 1.0f;
		mat.braking = 1.0f;
		mat.steering = 1.0f;
		mat.lateral_grip = 1.0f;
	}

	TMNFVehicleContactTimer timer = { st->tick * TICK_MS };
	TMNFVehicleContactContext contact_ctx;
	memset(&contact_ctx, 0, sizeof(contact_ctx));
	contact_ctx.vehicle = &car;
	contact_ctx.tuning = &G_TUNING.contact_tuning;
	contact_ctx.timer = &timer;
	contact_ctx.ground_material_indices = G_TUNING.gmat_indices;
	contact_ctx.ground_material_index_count = 32;
	contact_ctx.ground_materials = G_TUNING.gmat_ptrs;
	contact_ctx.ground_material_count = 2;

	CSceneVehicleCarAuxContext aux_ctx;
	memset(&aux_ctx, 0, sizeof(aux_ctx));
	aux_ctx.vehicle = &car;
	aux_ctx.tuning = &G_TUNING.aux_tuning;
	aux_ctx.steering_value = st->steering_value;

	GmIso4 model_iso;
	memset(&model_iso, 0, sizeof(model_iso));
	set_yaw_mat((GmMat3 *)&model_iso, st->yaw);
	model_iso.t[0] = st->live.pos.x;
	model_iso.t[1] = st->live.pos.y;
	model_iso.t[2] = st->live.pos.z;
	GmVec3 body_ref = st->live.pos;

	CSceneVehicleCarModel6Context m6_ctx;
	memset(&m6_ctx, 0, sizeof(m6_ctx));
	m6_ctx.vehicle = &car;
	m6_ctx.aux = &aux_ctx;
	m6_ctx.contact = &contact_ctx;
	m6_ctx.curves = &G_TUNING.set;
	m6_ctx.tuning = &G_TUNING.m6_tuning;
	m6_ctx.state = &st->m6_state;
	m6_ctx.model_iso_source = &model_iso;
	m6_ctx.body_reference_position = &body_ref;

	GmVec3 existing_force = { 0.0f, 0.0f, 0.0f };
	int sliding = 0;
	float brake_force = 0.0f;
	CSceneVehicleCar_ComputeForcesModel6(
		&m6_ctx, 1.0f, &existing_force, 1.0f, 1.0f,
		&local_speed, &local_ang, st->steering_value,
		1, &mat, &sliding, &brake_force);

	float fwd_speed = local_speed.z;
	float spd_abs = x87_sqrt(x87_add(x87_mul(vx, vx), x87_mul(vz, vz)));
	float grip_mult = mat.lateral_grip;

	float model_fx = car.total_force_added.x;
	float model_fz = car.total_force_added.z;
	if (!isfinite(model_fx) || model_fx > 50000.0f || model_fx < -50000.0f) model_fx = 0.0f;
	if (!isfinite(model_fz) || model_fz > 50000.0f || model_fz < -50000.0f) model_fz = 0.0f;

	float accel_curve_val = CFuncKeysReal_GetValue(&G_TUNING.c_accel, x87_mul(spd_abs, 3.6f), NULL);
	float local_az = 0.0f;
	if (car.input_gas > 0.0f) local_az = x87_add(local_az, x87_mul(accel_curve_val, mat.acceleration));
	if (car.input_brake > 0.0f) {
		if (fwd_speed > 0.5f) {
			local_az = x87_sub(local_az, x87_mul(32.0f, mat.braking));
		} else {
			local_az = x87_sub(local_az, x87_mul(10.0f, mat.acceleration));
		}
	}
	local_az = x87_sub(local_az, x87_add(x87_mul(0.015f, fwd_speed), x87_mul(0.0018f, x87_mul(fwd_speed, fabsf(fwd_speed)))));
	local_az = x87_add(local_az, x87_mul(model_fz, 0.0001f));

	float lat_damp = x87_mul(local_speed.x, x87_mul(6.5f, grip_mult));
	float local_ax = x87_sub(x87_mul(model_fx, 0.0001f), lat_damp);

	float wf_x = x87_mul(params.mass, x87_add(x87_mul(c, local_ax), x87_mul(s, local_az)));
	float wf_z = x87_mul(params.mass, x87_add(x87_mul(-s, local_ax), x87_mul(c, local_az)));

	st->live.force.x = wf_x;
	st->live.force.y = 0.0f;
	st->live.force.z = wf_z;

	CHmsForceFieldUniform fields[2];
	memset(fields, 0, sizeof(fields));
	fields[0].active = 1;
	fields[0].value.y = -9.81f;
	fields[1].active = 1;
	fields[1].value.x = wf_x / params.mass;
	fields[1].value.y = 0.0f;
	fields[1].value.z = wf_z / params.mass;

	CHmsCorpus collision_corpus;
	memset(&collision_corpus, 0, sizeof(collision_corpus));
	collision_corpus.dyna = &dyna;
	collision_corpus.live_iso = (const GmIso4 *)&st->live.rot;

	TmnfPhysicsCorpus pcorpus;
	memset(&pcorpus, 0, sizeof(pcorpus));
	pcorpus.collision_corpus = &collision_corpus;
	pcorpus.dyna = &dyna;
	pcorpus.vehicle = &car;

	CollisionRuntime c_runtime;
	CollisionRuntime_Init(&c_runtime);
	CHmsCollisionManager_SZone c_zone;
	CHmsCollisionManager_SZone_Init(&c_zone, &c_runtime);
	CHmsCollisionBuffer c_buf;
	CHmsCollisionBuffer_Init(&c_buf);

	TmnfPhysicsWorld world;
	memset(&world, 0, sizeof(world));
	world.force_fields = fields;
	world.force_field_count = 2;
	world.corpora = &pcorpus;
	world.corpus_count = 1;
	world.collision_zone = &c_zone;
	world.collision_buffer = c_buf;

	CHmsZoneDynamic_PhysicsStep2(&world, TICK_MS);

	CHmsCollisionBuffer_Destroy(&world.collision_buffer);
	CHmsCollisionManager_SZone_Destroy(&c_zone);

	st->live.pos.y = 0.0f;
	st->live.linVel.y = 0.0f;
	float steer_rate = x87_mul(st->steering_value, x87_mul(mat.steering, x87_mul(0.046f, (fwd_speed >= 0.0f ? 1.0f : -1.0f))));
	float spd_factor = x87_div(spd_abs, x87_add(spd_abs, 6.0f));
	float hi_spd_scale = x87_div(1.0f, x87_add(1.0f, x87_mul(0.00028f, x87_mul(spd_abs, spd_abs))));
	float dyaw = x87_mul(steer_rate, x87_mul(spd_factor, hi_spd_scale));
	st->yaw = x87_add(st->yaw, dyaw);
	set_yaw_mat(&st->live.rot, st->yaw);
	st->live.pos.x = x87_add(st->live.pos.x, x87_mul(st->live.linVel.x, DT_SEC));
	st->live.pos.z = x87_add(st->live.pos.z, x87_mul(st->live.linVel.z, DT_SEC));
	st->last_speed = x87_sqrt(x87_add(x87_mul(st->live.linVel.x, st->live.linVel.x),
	                                  x87_mul(st->live.linVel.z, st->live.linVel.z)));

	TrackProj proj = project_track(st->live.pos.x, st->live.pos.z, st->seg_idx);
	st->progress = proj.progress;
	st->lateral = proj.lateral;
	st->seg_idx = proj.seg_idx;
	st->on_grass = (proj.lateral > ROAD_HALF_WIDTH) ? 1 : 0;
	if (st->on_grass) st->off_track_ticks++;

	if (st->cp_count < NUM_CHECKPOINTS) {
		int wp = CHECKPOINT_WPS[st->cp_count];
		float dx = st->live.pos.x - TRACK_WP[wp].x;
		float dz = st->live.pos.z - TRACK_WP[wp].z;
		float dist = x87_sqrt(x87_add(x87_mul(dx, dx), x87_mul(dz, dz)));
		if (dist <= ROAD_HALF_WIDTH + 2.0f) {
			st->cp_mask |= (1u << st->cp_count);
			st->cp_count++;
		}
	}

	st->tick++;
	if (st->cp_count == NUM_CHECKPOINTS) {
		float fx = st->live.pos.x - TRACK_WP[FINISH_WP_IDX].x;
		float fz = st->live.pos.z - TRACK_WP[FINISH_WP_IDX].z;
		if (fz >= 0.0f && fabsf(fx) <= ROAD_HALF_WIDTH + 2.0f) {
			st->finished = 1;
			st->finish_tick = st->tick;
		}
	}
}

static void print_summary(const SimState *st) {
	printf("SUMMARY finished=%u ticks=%u finish_time_ms=%u checkpoints=%u total_checkpoints=%d "
	       "off_track_ticks=%u progress=%.4f finish_dist=%.4f lateral=%.4f "
	       "x=%.4f y=%.4f z=%.4f vx=%.4f vz=%.4f speed=%.4f yaw=%.5f\n",
	       st->finished, st->tick, st->tick * TICK_MS,
	       st->cp_count, NUM_CHECKPOINTS,
	       st->off_track_ticks, st->progress, TRACK_FINISH_DIST, st->lateral,
	       st->live.pos.x, st->live.pos.y, st->live.pos.z,
	       st->live.linVel.x, st->live.linVel.z, st->last_speed, st->yaw);
}

static void print_trace_line(const SimState *st) {
	printf("%u %.4f %.4f %.4f %.4f %.4f %.5f %.4f %.1f %.1f %.3f %u %u %u %u\n",
	       st->tick, st->live.pos.x, st->live.pos.y, st->live.pos.z,
	       st->live.linVel.x, st->live.linVel.z, st->yaw, st->last_speed,
	       st->last_gas, st->last_brake, st->last_steer,
	       st->cp_count, st->finished, st->off_track_ticks, (unsigned)st->on_grass);
}

static int cmd_replay(int do_trace) {
	SimState st;
	sim_reset(&st);
	char buf[32];
	while (scanf("%31s", buf) == 1) {
		int a = parse_action(buf);
		if (a < 0) {
			fprintf(stderr, "Unknown action token: %s\n", buf);
			return 2;
		}
		sim_step(&st, a);
		if (do_trace) print_trace_line(&st);
		if (st.finished || st.tick >= MAX_TICKS_CAP) break;
	}
	print_summary(&st);
	return 0;
}

static int choose_baseline_action(const SimState *st, int mode) {
	if (mode == 0) return 0; /* full_throttle */
	int target_wp = st->seg_idx + 1;
	if (target_wp >= FINISH_WP_IDX) target_wp = FINISH_WP_IDX;
	if (st->cp_count < NUM_CHECKPOINTS && target_wp > CHECKPOINT_WPS[st->cp_count]) {
		target_wp = CHECKPOINT_WPS[st->cp_count];
	}
	float dx = TRACK_WP[target_wp].x - st->live.pos.x;
	float dz = TRACK_WP[target_wp].z - st->live.pos.z;
	float desired_yaw = x87_atan2(dx, dz);
	float err = desired_yaw - st->yaw;
	while (err > 3.14159265f) err -= 6.2831853f;
	while (err < -3.14159265f) err += 6.2831853f;
	if (err > 0.05f) return 2;  /* GR */
	if (err < -0.05f) return 1; /* GL */
	return 0;                   /* G */
}

static int cmd_baseline(const char *kind, int max_ticks) {
	int mode = (strcmp(kind, "full_throttle") == 0) ? 0 : 1;
	SimState st;
	sim_reset(&st);
	static uint8_t acts[MAX_TICKS_CAP];
	int n = 0;
	while (!st.finished && n < max_ticks && n < MAX_TICKS_CAP) {
		int a = choose_baseline_action(&st, mode);
		acts[n++] = (uint8_t)a;
		sim_step(&st, a);
	}
	printf("ACTIONS");
	for (int i = 0; i < n; ++i) printf(" %s", ACTIONS[acts[i]].name);
	printf("\n");
	print_summary(&st);
	return 0;
}

#define MACRO_LEN 8
#define MAX_BEAM 256
#define MAX_MACRO_STEPS (MAX_TICKS_CAP / MACRO_LEN)

typedef struct {
	SimState st;
	float score;
	uint8_t hist[MAX_MACRO_STEPS];
	int depth;
} BeamNode;

static float eval_node(const SimState *st) {
	if (st->finished) {
		return 100000.0f - (float)st->finish_tick * 10.0f - (float)st->off_track_ticks * 0.25f;
	}
	int next_wp = (st->cp_count < NUM_CHECKPOINTS) ? CHECKPOINT_WPS[st->cp_count] : FINISH_WP_IDX;
	float dx = TRACK_WP[next_wp].x - st->live.pos.x;
	float dz = TRACK_WP[next_wp].z - st->live.pos.z;
	float dist_next = x87_sqrt(x87_add(x87_mul(dx, dx), x87_mul(dz, dz)));
	float desired_yaw = x87_atan2(dx, dz);
	float herr = desired_yaw - st->yaw;
	while (herr > 3.14159265f) herr -= 6.2831853f;
	while (herr < -3.14159265f) herr += 6.2831853f;
	float align = x87_cos(herr);
	float s = (float)st->cp_count * 4000.0f - dist_next * 14.0f;
	s += align * (st->last_speed * 4.0f + 120.0f);
	if (st->lateral > ROAD_HALF_WIDTH) {
		s -= (st->lateral - ROAD_HALF_WIDTH) * 3.0f;
	}
	s -= (float)st->off_track_ticks * 0.5f;
	return s;
}

static int cmp_beam_desc(const void *a, const void *b) {
	float sa = ((const BeamNode *)a)->score;
	float sb = ((const BeamNode *)b)->score;
	if (sb > sa) return 1;
	if (sb < sa) return -1;
	return 0;
}

static int eval_actions(const uint8_t *acts, int n, SimState *out) {
	sim_reset(out);
	for (int i = 0; i < n; ++i) {
		sim_step(out, acts[i]);
		if (out->finished) break;
	}
	return out->tick;
}

static int is_better_final(const SimState *a, const SimState *b) {
	if (a->finished != b->finished) return a->finished > b->finished;
	if (a->finished) {
		if (a->tick != b->tick) return a->tick < b->tick;
		if (a->off_track_ticks != b->off_track_ticks) return a->off_track_ticks < b->off_track_ticks;
		return a->last_speed > b->last_speed;
	}
	if (a->cp_count != b->cp_count) return a->cp_count > b->cp_count;
	return a->progress > b->progress;
}

static int cmd_solve(int beam_width, int max_ticks) {
	if (beam_width < 4) beam_width = 4;
	if (beam_width > MAX_BEAM) beam_width = MAX_BEAM;
	if (max_ticks > MAX_TICKS_CAP) max_ticks = MAX_TICKS_CAP;

	static BeamNode cur[MAX_BEAM];
	static BeamNode nxt[MAX_BEAM * NUM_ACTIONS];
	int cur_n = 1;
	memset(&cur[0], 0, sizeof(cur[0]));
	sim_reset(&cur[0].st);
	cur[0].score = eval_node(&cur[0].st);

	int max_depth = max_ticks / MACRO_LEN;
	BeamNode best_fin;
	int have_fin = 0;

	for (int d = 0; d < max_depth; ++d) {
		int nxt_n = 0;
		for (int i = 0; i < cur_n; ++i) {
			if (cur[i].st.finished) continue;
			for (int a = 0; a < NUM_ACTIONS; ++a) {
				BeamNode *cand = &nxt[nxt_n++];
				*cand = cur[i];
				for (int k = 0; k < MACRO_LEN && !cand->st.finished; ++k) {
					sim_step(&cand->st, a);
				}
				cand->hist[d] = (uint8_t)a;
				cand->depth = d + 1;
				cand->score = eval_node(&cand->st);
				if (cand->st.finished) {
					if (!have_fin || is_better_final(&cand->st, &best_fin.st)) {
						best_fin = *cand;
						have_fin = 1;
					}
				}
			}
		}
		if (nxt_n == 0) break;
		qsort(nxt, (size_t)nxt_n, sizeof(BeamNode), cmp_beam_desc);
		cur_n = nxt_n < beam_width ? nxt_n : beam_width;
		memcpy(cur, nxt, (size_t)cur_n * sizeof(BeamNode));
		if (have_fin && (d + 1) * MACRO_LEN > (int)best_fin.st.tick + 40) break;
	}

	const BeamNode *winner = have_fin ? &best_fin : &cur[0];
	static uint8_t best_acts[MAX_TICKS_CAP];
	static uint8_t trial_acts[MAX_TICKS_CAP];
	int act_len = 0;
	for (int d = 0; d < winner->depth && act_len < MAX_TICKS_CAP; ++d) {
		for (int k = 0; k < MACRO_LEN && act_len < MAX_TICKS_CAP; ++k) {
			best_acts[act_len++] = winner->hist[d];
		}
	}

	SimState best_st, trial_st;
	eval_actions(best_acts, act_len, &best_st);
	act_len = (int)best_st.tick;

	static const int WIN_SIZES[4] = { 16, 8, 4, 2 };
	static const int TRY_ACTS[6] = { 0, 1, 2, 3, 4, 5 };
	for (int pass = 0; pass < 2; ++pass) {
		int improved_pass = 0;
		for (int wi = 0; wi < 4; ++wi) {
			int w = WIN_SIZES[wi];
			for (int pos = 0; pos < act_len; pos += w) {
				int end = pos + w;
				if (end > act_len) end = act_len;
				for (int ai = 0; ai < 6; ++ai) {
					int a = TRY_ACTS[ai];
					memcpy(trial_acts, best_acts, (size_t)act_len);
					int changed = 0;
					for (int j = pos; j < end; ++j) {
						if (trial_acts[j] != (uint8_t)a) {
							trial_acts[j] = (uint8_t)a;
							changed = 1;
						}
					}
					if (!changed) continue;
					eval_actions(trial_acts, act_len, &trial_st);
					if (is_better_final(&trial_st, &best_st)) {
						memcpy(best_acts, trial_acts, (size_t)trial_st.tick);
						best_st = trial_st;
						act_len = (int)best_st.tick;
						improved_pass = 1;
					}
				}
			}
		}
		if (!improved_pass) break;
	}

	printf("ACTIONS");
	for (int i = 0; i < (int)best_st.tick; ++i) printf(" %s", ACTIONS[best_acts[i]].name);
	printf("\n");
	print_summary(&best_st);
	return 0;
}

int main(int argc, char **argv) {
	if (argc < 2) {
		fprintf(stderr, "usage: %s <replay [trace] | baseline <full_throttle|naive_center> [max_ticks] | solve <beam_width> <max_ticks>>\n", argv[0]);
		return 2;
	}
	init_track_geom();
	init_shared_tuning();

	if (strcmp(argv[1], "replay") == 0) {
		int do_trace = (argc >= 3 && strcmp(argv[2], "trace") == 0);
		return cmd_replay(do_trace);
	} else if (strcmp(argv[1], "baseline") == 0) {
		const char *kind = (argc >= 3) ? argv[2] : "naive_center";
		int max_ticks = (argc >= 4) ? atoi(argv[3]) : 2000;
		return cmd_baseline(kind, max_ticks);
	} else if (strcmp(argv[1], "solve") == 0) {
		int bw = (argc >= 3) ? atoi(argv[2]) : 64;
		int max_ticks = (argc >= 4) ? atoi(argv[3]) : 2000;
		return cmd_solve(bw, max_ticks);
	}
	fprintf(stderr, "Unknown subcommand: %s\n", argv[1]);
	return 2;
}
