// Count on-screen windows and focus only for the supplied child PID.
// No screen images, text, window titles or information about other apps is saved.
#import <Cocoa/Cocoa.h>
#import <CoreGraphics/CoreGraphics.h>
#include <signal.h>
#include <unistd.h>

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc != 3) return 2;
        pid_t pid = (pid_t)atoi(argv[1]);
        if (pid <= 1 || kill(pid, 0) != 0) return 3;
        NSString *file = [NSString stringWithUTF8String:argv[2]];
        NSWorkspace *ws = NSWorkspace.sharedWorkspace;
        __block int activated = 0;
        id hook = [ws.notificationCenter addObserverForName:NSWorkspaceDidActivateApplicationNotification
            object:nil queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification *event) {
                NSRunningApplication *app = event.userInfo[NSWorkspaceApplicationKey];
                if (app.processIdentifier == pid) activated++;
            }];
        int polls = 0, visible = 0, focus = 0, failures = 0, regular = 0;
        const CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
        while (kill(pid, 0) == 0 && getppid() != 1) {
            @autoreleasepool {
                NSArray *windows = CFBridgingRelease(CGWindowListCopyWindowInfo(
                    kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements, kCGNullWindowID));
                if (windows == nil) failures++;
                for (NSDictionary *window in windows) {
                    if ([window[(id)kCGWindowOwnerPID] intValue] == pid &&
                        [window[(id)kCGWindowAlpha] doubleValue] > 0) {
                        visible++;
                        break;
                    }
                }
                if (ws.frontmostApplication.processIdentifier == pid) focus++;
                NSRunningApplication *app = [NSRunningApplication runningApplicationWithProcessIdentifier:pid];
                if (app && app.activationPolicy == NSApplicationActivationPolicyRegular) regular++;
                polls++;
                if (visible || focus || activated || failures || regular) break;
                [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.04]];
            }
        }
        [ws.notificationCenter removeObserver:hook];
        NSDictionary *check = @{@"pid":@(pid), @"samples":@(polls), @"visible":@(visible),
            @"frontmost":@(focus), @"activations":@(activated), @"failures":@(failures),
            @"regularPolicy":@(regular), @"elapsed":@(CFAbsoluteTimeGetCurrent()-start)};
        NSData *json = [NSJSONSerialization dataWithJSONObject:check options:0 error:nil];
        if (![json writeToFile:file atomically:YES]) return 4;
        return (visible || focus || activated || failures || regular || polls == 0) ? 1 : 0;
    }
}
