# Tips tests

`Tips.storekit` belongs to the UI test bundle only, never to the app. Until the lines
below are added, `TipsTests.swift` is not built.

## scripts/xcode-project.rb

Inside `if test == '1'`, after the loop that adds `ios-extra/uitests/*.swift`:

```ruby
  tip_files = project.main_group.new_group('Tips', File.join(root, 'ios-extra/tips'))
  tests.add_file_references([tip_files.new_file(File.join(root, 'ios-extra/tips/TipsTests.swift'))])
  tests.add_resources([tip_files.new_file(File.join(root, 'ios-extra/tips/Tips.storekit'))])
```

## ios-extra/stub/stub.js

Inside `const steps = {`:

```js
    async tipList() {
      const { tips } = await P().tips();
      const ids = ['banana', 'coffee', 'burrito'].map(k => `com.tyrellpowe.nononsensecal.tip.${k}`);
      say('tipList', tips.map(t => t.id).join() === ids.join(), tips.map(t => t.price).join(' '));
    },
    async tipBuy() {
      const { result } = await P().tip({ id: 'com.tyrellpowe.nononsensecal.tip.coffee' });
      say('tipBuy', result === 'done', result);
    },
    async tipBuyAgain() {
      const { result } = await P().tip({ id: 'com.tyrellpowe.nononsensecal.tip.coffee' });
      say('tipBuyAgain', result === 'done', result);
    },
    async tipAsk() {
      await P().addListener('tipDone', () => say('tipApproved', true));
      const { result } = await P().tip({ id: 'com.tyrellpowe.nononsensecal.tip.banana' });
      say('tipAsk', result === 'pending', result);
    },
    async tipFail() {
      const { result } = await P().tip({ id: 'com.tyrellpowe.nononsensecal.tip.burrito' });
      say('tipFail', result === 'failed', result);
    },
    async tipUnknown() {
      const { result } = await P().tip({ id: 'com.example.other' });
      say('tipUnknown', result === 'failed', result);
    },
```
