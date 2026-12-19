---
title: "What Each Verdict Means and How to Fix It"
category: Tutorial
summary: Accepted, Wrong Answer, Time Limit Exceeded, Memory Limit Exceeded, Runtime Error and Compilation Error, explained one by one with the usual causes and what to check first.
---

After you submit, the judge runs your program on a set of tests and gives back one word or phrase. That result is called a verdict. A test is one input file together with its correct output. Your program must pass every test to be accepted. When it fails, our site also tells you the number of the first test that failed, which is a useful clue.

This post goes through each verdict, says what it means, and shows what to check first.

## A small example

Here is a tiny problem: read two integers and print their sum. For the input `3 4`, the correct output is `7`.

A first-year student often writes this:

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    int a, b;
    cin >> a >> b;
    cout << "Sum = " << a + b << "\n";
}
```

Output for `3 4`:

```text
Sum = 7
```

On your computer this looks fine. The judge gives Wrong Answer. Why? The judge compares your output with the correct output word by word. The correct output has one word, `7`. Yours has three: `Sum`, `=` and `7`. Print only what the output section asks for.

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    int a, b;
    cin >> a >> b;
    cout << a + b << "\n";
}
```

Output for `3 4`:

```text
7
```

Now the verdict is Accepted.

## Accepted

Accepted means your program gave the correct output on every test, within the time and memory limits. There is nothing to fix. It is still worth reading other people's solutions later, since a shorter or faster idea often exists.

## Wrong Answer

Wrong Answer means your program finished but printed something different from the correct output on at least one test.

The common causes are extra text like the example above, a wrong formula, an `int` that overflowed, or a missed case such as $N = 1$, all values equal, or negative numbers. To find the bug, make small inputs by hand, work out the answer on paper, and compare with your program. Edge cases are the smallest and largest inputs the constraints allow. Test those first.

## Time Limit Exceeded

Time Limit Exceeded means your program ran longer than the time limit on some test. The judge stops it, so it may have been correct, only too slow.

First check the complexity. If $N$ can be $2 \cdot 10^5$ and you have two nested loops over $N$, that is about $4 \cdot 10^{10}$ steps, which is far too many. You need a better idea, not small speed tricks. If the complexity looks fine, check the input and output speed. In C++, add `ios::sync_with_stdio(false);` and `cin.tie(nullptr);` at the start of `main`, and print `"\n"` instead of `endl`. Also check for a loop that never ends, for example a `while` loop whose variable never changes.

## Memory Limit Exceeded

Memory Limit Exceeded means your program used more memory than the problem allows. Memory limits are often 256 MB.

A quick way to estimate memory: an `int` takes 4 bytes and a `long long` takes 8. An array of $10^8$ `int` values needs 400 MB, which is too much. Check the sizes of your arrays and vectors against the constraints. Often you only need the previous row of a table, not the whole table. Recursion that goes very deep also uses memory, because each call keeps its own variables.

## Runtime Error

Runtime Error means your program crashed while running. The most common cause is reading or writing outside an array, like `a[n]` when the array has size `n`. Others are dividing by zero, recursion that never stops or goes too deep, and returning a value other than 0 from `main`.

Go to the failing test number and think about which input could cause each of these. For array bounds, try the largest $N$ from the constraints and make sure your array is at least that big.

## Compilation Error

Compilation Error means the judge could not turn your code into a program. A compiler is the tool that does that conversion. Nothing was run, so on our site this verdict does not add penalty time.

Read the error message. It gives a line number and a short reason. Common causes are a missing semicolon, a misspelled name, or choosing the wrong language when you submit, for example sending C++ code with C selected. If your code compiles at home but not on the judge, check that you picked "C++17 (GCC)" in the language list.

## What to do after a failed verdict

1. Read the verdict and the failing test number.
2. Write two or three small tests by hand, including the smallest and largest cases.
3. Paste each one into the custom input box, press "Run with this input", and compare with your hand answers.
4. Fix one thing at a time and submit again.

## Practice tips

- Solve an easy problem, then change your code on purpose to get each verdict: add extra text, make a loop too slow, read past the end of an array. Seeing each verdict once makes it easy to recognise later.
- For every Wrong Answer you get this month, write down the cause. After a few weeks you will see the same two or three mistakes repeat.
- Practise problems with tricky edge cases, such as $N = 1$, all values equal, or zero in the input.
