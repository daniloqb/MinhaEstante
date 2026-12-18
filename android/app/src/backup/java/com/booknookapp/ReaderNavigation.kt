package com.booknookapp

internal object ReaderNavigation {
    fun page(input:String,total:Int):Int? = input.trim().takeIf{it.matches(Regex("[0-9]+"))}
        ?.toIntOrNull()?.takeIf{it in 1..total}
}
