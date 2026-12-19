---
title: "Prefix Sums: Answer Range Sum Questions Fast"
category: Tutorial
summary: Build a prefix sum array once and answer every "sum from l to r" question with one subtraction. A worked range sum problem, with the full C++ solution.
---

Many problems ask the same kind of question again and again: what is the sum of the numbers from position $l$ to position $r$? If you add the numbers up each time, a large test will be too slow. Prefix sums let you answer each question with one subtraction. This post explains the idea with a small array first, then solves a full problem.

## Start by hand

Take the array `3 1 4 1 5`. We number the positions from 1, so $a_1 = 3$, $a_2 = 1$, and so on.

Question: what is the sum from position 2 to position 4? By hand, it is $1 + 4 + 1 = 6$.

Now write a second row. In each place, put the total of all numbers up to and including that place.

| Position $i$ | 0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| $a_i$ | | 3 | 1 | 4 | 1 | 5 |
| $p_i$ | 0 | 3 | 4 | 8 | 9 | 14 |

This second row is called the prefix sum array. A prefix is the start of the array, and $p_i$ is the sum of the prefix that ends at position $i$. We also add $p_0 = 0$, the sum of nothing. You will see why in a moment.

## The idea

Look at $p_4 = 9$. It is $3 + 1 + 4 + 1$. Look at $p_1 = 3$. It is just $3$. If we subtract, the 3 cancels and we are left with $1 + 4 + 1 = 6$. That is exactly the sum from position 2 to 4.

This works for any range. The sum from $l$ to $r$ is

$$
p_r - p_{l-1}
$$

The term $p_r$ includes everything up to $r$. The term $p_{l-1}$ is everything before $l$. Removing it leaves only the range.

Here is why $p_0 = 0$ matters. For a range that starts at position 1, the formula needs $p_0$. Since it is 0, the answer is just $p_r$, and we do not need a special case.

Building the array is one pass: $p_i = p_{i-1} + a_i$. That takes $O(N)$ time. After that, each question takes $O(1)$ time, which means a fixed number of steps no matter how big $N$ is.

## Worked problem

> You are given an array of $N$ integers and $Q$ questions. Each question gives $l$ and $r$. For each question, print the sum of $a_l, a_{l+1}, \ldots, a_r$.
>
> **Constraints.** $1 \le N, Q \le 2 \cdot 10^5$, $1 \le a_i \le 10^9$, $1 \le l \le r \le N$.

First check the simple idea. Each question could cover the whole array, so adding up the range costs up to $N$ steps. With $Q$ questions that is $N \cdot Q = 4 \cdot 10^{10}$ steps. A judge does about $10^8$ simple steps per second, so this is far too slow.

With prefix sums, we spend $N$ steps building $p$, then one step per question. That is about $4 \cdot 10^5$ steps in total.

One more check: the size of the answer. A range can hold $2 \cdot 10^5$ numbers, each up to $10^9$. The sum can reach $2 \cdot 10^{14}$, which does not fit in an `int`. So the prefix array uses `long long`.

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, q;
    cin >> n >> q;
    vector<long long> p(n + 1, 0);
    for (int i = 1; i <= n; i++) {
        long long x;
        cin >> x;
        p[i] = p[i - 1] + x;
    }
    while (q--) {
        int l, r;
        cin >> l >> r;
        cout << p[r] - p[l - 1] << "\n";
    }
}
```

Input:

```text
5 3
3 1 4 1 5
2 4
1 5
3 3
```

Output:

```text
6
14
4
```

Check each line against the table. For `2 4`, $p_4 - p_1 = 9 - 3 = 6$. For `1 5`, $p_5 - p_0 = 14 - 0 = 14$. For `3 3`, $p_3 - p_2 = 8 - 4 = 4$, which is just $a_3$.

## Things to watch

The array $p$ has size $N + 1$, not $N$, because of the extra $p_0$. If you make it size $N$, then `p[n]` is outside the array.

Read whether the problem numbers positions from 0 or from 1. If the input uses positions from 0, the sum from $l$ to $r$ becomes $p_{r+1} - p_l$, where $p_i$ is the sum of the first $i$ numbers. Work out one small question by hand to be sure.

Prefix sums only help when the array does not change between questions. If the problem also asks you to change values, you need a different structure, such as a Fenwick tree, which is a topic for a later post.

## Where else it helps

The same idea works for counting. Suppose you want to know how many even numbers are between $l$ and $r$. Make a row where each place is 1 if the number is even and 0 if not, build its prefix sums, and subtract the same way. Any question of the form "how many in this range" or "total in this range" on a fixed array is a good sign that prefix sums will work.

## Practice tips

- Solve a static range sum problem, then a version where you count values that meet a condition in a range.
- Try a problem that asks for the number of subarrays with sum equal to $K$. It uses prefix sums together with counting equal values.
- After that, try a two-dimensional prefix sum, where you answer the sum of a rectangle in a grid.
