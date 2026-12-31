#import <AppKit/AppKit.h>
#include "drop.hpp"

// A transparent drag destination over WKWebView. Ordinary clicks pass through.
@interface ExplorerDropView : NSView <NSDraggingDestination> {
@public
    Drop receive;
}
@end
@implementation ExplorerDropView
- (NSView *)hitTest:(NSPoint)point { return nil; }
- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)sender { return NSDragOperationCopy; }
- (BOOL)performDragOperation:(id<NSDraggingInfo>)sender {
    NSArray *urls = [sender.draggingPasteboard readObjectsForClasses:@[[NSURL class]]
        options:@{NSPasteboardURLReadingFileURLsOnlyKey:@YES}];
    std::vector<std::string> paths;
    for (NSURL *url in urls)
        if (url.fileURL) paths.emplace_back(url.fileSystemRepresentation);
    receive(std::move(paths));
    return YES;
}
@end

void register_drop(void *view, Drop callback) {
    NSView *browser = (__bridge NSView *)view;
    ExplorerDropView *overlay = [[ExplorerDropView alloc] initWithFrame:browser.bounds];
    overlay->receive = std::move(callback);
    overlay.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [overlay registerForDraggedTypes:@[NSPasteboardTypeFileURL]];
    [browser addSubview:overlay];
}
